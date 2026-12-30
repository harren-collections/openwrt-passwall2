'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.nodes as nodesHelper';

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getEnv()
		]);
	},

	renderVersions(env) {
		const appname = 'passwall2';
		const coms = env.coms || [];
		const items = [ { key: appname, name: 'PassWall2' } ].concat(coms);
		const appInfo = {};
		const buttons = [];
		let inProgress = 0, componentUpdates = 0, luciUpdating = false;

		const syncButtons = () => {
			buttons.forEach(btn => {
				const app = btn.getAttribute('data-app');
				btn.disabled = !!btn._locked || luciUpdating || (app === appname && componentUpdates > 0);
			});
		};
		const lockBtn = (btn, locked) => { btn._locked = locked; syncButtons(); };

		const addNotice = () => {
			if (inProgress === 0) {
				window.onbeforeunload = (e) => {
					e.returnValue = _('Updating, are you sure to close?');
					return e.returnValue;
				};
			}
			inProgress++;
		};
		const removeNotice = (app) => {
			if (app === appname) luciUpdating = false;
			else if (app) componentUpdates--;
			inProgress--;
			syncButtons();
			if (inProgress === 0) window.onbeforeunload = null;
		};

		const rows = items.map(it => {
			const verSpan = E('span', { class: 'pw-muted' }, _('Collecting data...'));
			const detailSpan = E('span', { style: 'overflow-wrap:anywhere;' });
			const checkBtn = E('button', { type: 'button', class: 'btn cbi-button cbi-button-apply', 'data-app': it.key }, _('Check update'));
			const forceBtn = E('button', { type: 'button', class: 'btn cbi-button cbi-button-apply', 'data-app': it.key, style: 'display:none;' }, _('Force update'));
			buttons.push(checkBtn, forceBtn);

			if (it.key === appname) {
				pw.appVersion().then(r => { verSpan.textContent = (r && r.code === 1 && r.data) ? r.data : _('Null'); });
			} else {
				pw.comVersion(it.key).then(r => { verSpan.textContent = (r && r.code === 1 && r.data) ? r.data : _('Null'); });
			}

			const onError = (btn, msg, checking) => {
				lockBtn(btn, false);
				btn.textContent = _('Retry');
				if (it.key === appname && !checking && !msg) msg = _('Unknown error');
				if (msg) detailSpan.textContent = msg;
			};

			const onSuccess = (btn) => {
				btn.textContent = _('Update successful');
				lockBtn(btn, true);
				if (inProgress === 0) {
					setTimeout(() => { if (inProgress === 0 && !luciUpdating) window.location.reload(); }, 1000);
				}
			};

			const installLuci = (btn, id) => {
				btn.textContent = _('Installing...');
				detailSpan.textContent = _('Do not refresh or switch pages during installation.');
				let finished = false, pending = false;
				const finish = (code) => {
					if (finished) return;
					finished = true;
					clearInterval(timer);
					removeNotice(appname);
					if (code) onError(btn, _('Update failed'));
					else { window.onbeforeunload = null; window.location.reload(); }
				};
				const timer = setInterval(() => {
					if (pending) return;
					pending = true;
					fetch(L.resource(appname + '-update/' + id + '.json?_=' + Date.now()))
						.then(r => r.json())
						.then(j => { if (j && typeof j.code === 'number') finish(j.code); })
						.catch(() => {})
						.finally(() => { pending = false; });
				}, 1000);
				pw.appUpdate({
					task: 'install',
					id,
					force: appInfo[appname].has_update ? '0' : '1',
					languages: appInfo[appname].languages || ''
				}).then(j => {
					if (!j || typeof j.code !== 'number' || j.code) finish(1);
				}).catch(() => finish(1));
			};

			const doUpdate = (btn) => {
				const app = it.key;
				if (luciUpdating || (app === appname && componentUpdates > 0)) return;
				const info = appInfo[app];
				if (!info || !info.data) { onError(btn, _('Update failed')); return; }
				let dlList = [ info.data ];
				if (app === appname && Array.isArray(info.i18n)) dlList = dlList.concat(info.i18n);
				if (dlList.some(a => !a || !a.browser_download_url)) { onError(btn, _('Update failed')); return; }

				if (app === appname) luciUpdating = true;
				else componentUpdates++;
				lockBtn(btn, true);
				btn.textContent = _('Downloading...');
				addNotice();

				const dlId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
				let totalSize = dlList.reduce((acc, a) => acc + (Number(a.size) || 0), 0);
				if (!isFinite(totalSize) || totalSize <= 0) totalSize = 0;

				let progressActive = true, progressPending = false, progressTimer = null;
				const stopProgress = () => {
					progressActive = false;
					if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
				};
				const pollProgress = () => {
					if (!progressActive || progressPending || totalSize <= 0) return;
					progressPending = true;
					const fn = app === appname
						? pw.appUpdate({ task: 'progress', id: dlId, total_size: String(totalSize) })
						: pw.comUpdate({ name: app, task: 'progress', id: dlId, total_size: String(totalSize) });
					fn.then(j => {
						if (progressActive && j && !j.code && typeof j.percent === 'number')
							btn.textContent = _('Downloading...') + ' ' + j.percent + '%';
					}).catch(() => {}).finally(() => { progressPending = false; });
				};
				if (totalSize > 0) {
					pollProgress();
					progressTimer = setInterval(pollProgress, 1000);
				}

				const moveFile = (file) => {
					btn.textContent = _('Moving...');
					pw.comUpdate({ name: app, task: 'move', file }).then(j => {
						removeNotice(app);
						if (!j || j.code) onError(btn, j && j.error);
						else onSuccess(btn);
					}).catch(() => { removeNotice(app); onError(btn); });
				};

				const download = (part) => {
					const asset = dlList[part - 1];
					const sz = String((app === appname && part === 1 ? totalSize : asset.size) / 1024);
					const req = app === appname
						? pw.appUpdate({ id: dlId, part, url: asset.browser_download_url, size: sz })
						: pw.comUpdate({ name: app, id: dlId, url: asset.browser_download_url, size: sz });
					req.then(j => {
						if (j && !j.code && app === appname && part < dlList.length) {
							download(part + 1);
							return;
						}
						stopProgress();
						if (!j || j.code) {
							removeNotice(app);
							onError(btn, j && (j.error || _('Update failed')));
						} else if (app === appname) {
							installLuci(btn, dlId);
						} else if (j.zip) {
							btn.textContent = _('Unpacking...');
							pw.comUpdate({ name: app, task: 'extract', file: j.file, subfix: info.type || '' }).then(ex => {
								if (!ex || ex.code) { removeNotice(app); onError(btn, ex && ex.error); }
								else moveFile(ex.file);
							}).catch(() => { removeNotice(app); onError(btn); });
						} else {
							moveFile(j.file);
						}
					}).catch(() => {
						stopProgress();
						removeNotice(app);
						onError(btn, _('Update failed'));
					});
				};
				download(1);
			};

			const checkUpdate = (btn) => {
				lockBtn(btn, true);
				btn.textContent = _('Updating...');
				detailSpan.textContent = '';
				addNotice();
				const req = it.key === appname ? pw.appCheck() : pw.comCheck(it.key);
				req.then(j => {
					removeNotice();
					if (!j || j.code) {
						appInfo[it.key] = undefined;
						onError(btn, j && j.error, true);
					} else {
						appInfo[it.key] = j;
						if (j.has_update) {
							lockBtn(btn, false);
							btn.textContent = _('Click to update');
							if (j.remote_version) {
								const em = E('em', { style: 'color:#fb6340;' }, j.remote_version);
								detailSpan.innerHTML = '';
								detailSpan.appendChild(j.html_url ? E('a', { href: j.html_url, target: '_blank' }, [ em ]) : em);
							}
						} else {
							lockBtn(btn, true);
							btn.textContent = _('It is the latest version');
							forceBtn.style.display = '';
						}
					}
				}).catch(() => {
					removeNotice();
					onError(btn, _('Unexpected error'), true);
				});
			};

			checkBtn.addEventListener('click', () => {
				if (appInfo[it.key] === undefined) checkUpdate(checkBtn);
				else doUpdate(checkBtn);
			});
			forceBtn.addEventListener('click', () => doUpdate(forceBtn));

			return E('div', { class: 'cbi-value' }, [
				E('label', { class: 'cbi-value-title' }, [
					it.name + ' ' + _('Version'),
					E('div', { style: 'font-size:0.85em;font-weight:normal;' }, [ verSpan ])
				]),
				E('div', { class: 'cbi-value-field' }, [
					E('div', { class: 'pw-btn-row' }, [ checkBtn, forceBtn, detailSpan ])
				])
			]);
		});

		return E('div', {}, rows);
	},

	render(data) {
		const env = data[1] || {};
		const m = new form.Map('passwall2');
		const s = m.section(form.NamedSection, '@global_app[0]', 'global_app', _('App Update'));

		const verOpt = s.option(form.DummyValue, '_versions');
		verOpt.renderWidget = () => this.renderVersions(env);

		let o = s.option(form.Value, 'gh_proxy_url', _('GitHub Proxy'), _('Use GitHub instead of proxy nodes for component updates.'));
		o.default = '';
		nodesHelper.getGhProxies().forEach(([ k, l ]) => o.value(k, l));

		(env.coms || []).forEach(c => {
			o = s.option(form.Value, c.key.replace(/-/g, '_') + '_file', _('%s App Path').format(c.name));
			o.default = c.default_path;
			o.placeholder = c.default_path;
			o.remove = (sid) => uci.set('passwall2', sid, c.key.replace(/-/g, '_') + '_file', c.default_path);
		});

		o = s.option(form.DummyValue, '_tips', ' ');
		o.rawhtml = true;
		o.cfgvalue = () => '<span style="color:#fb6340;">' + _('if you want to run from memory, change the path, /tmp beginning then save the application and update it manually.') + '</span>';

		return m.render();
	}
});
