'use strict';
'require view';
'require form';
'require uci';
'require poll';
'require ui';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getEnv(),
			pw.getValidNodes()
		]);
	},

	renderStatusCards() {
		const coreSpan = E('span', { class: 'pw-red' }, _('NOT RUNNING'));
		const baiduSpan = E('span', { class: 'pw-red' }, _('Touch Check'));
		const googleSpan = E('span', { class: 'pw-red' }, _('Touch Check'));
		const githubSpan = E('span', { class: 'pw-red' }, _('Touch Check'));

		poll.add(() => pw.indexStatus().then(data => {
			if (data && data.global_status) {
				coreSpan.className = 'pw-green';
				coreSpan.textContent = _('RUNNING');
			} else {
				coreSpan.className = 'pw-red';
				coreSpan.textContent = _('NOT RUNNING');
			}
		}), 5);

		const makeChecker = (span, url) => {
			let busy = false;
			return () => {
				if (busy) return;
				busy = true;
				span.className = 'pw-muted';
				span.textContent = _('Check...');
				pw.connectStatus(url).then(rv => {
					busy = false;
					if (rv && rv.ping_type === 'curl' && rv.use_time !== '') {
						const ms = parseFloat(rv.use_time);
						span.className = ms < 1000 ? 'pw-green' : (ms < 2000 ? 'pw-yellow' : 'pw-red');
						span.textContent = rv.use_time + ' ms';
					} else {
						span.className = 'pw-red';
						span.textContent = _('Problem detected!');
					}
				}).catch(() => {
					busy = false;
					span.className = 'pw-red';
					span.textContent = _('Problem detected!');
				});
			};
		};

		return E('div', { class: 'cbi-section' }, [
			E('div', { class: 'pw-status-grid' }, [
				E('div', { class: 'pw-status-card' }, [
					E('img', { src: L.resource('passwall2/icons/core.png'), draggable: 'false' }),
					E('div', { class: 'pw-status-text' }, [ 'Core', E('br'), coreSpan ])
				]),
				E('div', { class: 'pw-status-card clickable', click: makeChecker(baiduSpan, 'https://www.baidu.com') }, [
					E('img', { src: L.resource('passwall2/icons/baidu.png'), draggable: 'false' }),
					E('div', { class: 'pw-status-text' }, [ _('Baidu Connection'), E('br'), baiduSpan ])
				]),
				E('div', { class: 'pw-status-card clickable', click: makeChecker(googleSpan, 'https://www.google.com/generate_204') }, [
					E('img', { src: L.resource('passwall2/icons/google.png'), draggable: 'false' }),
					E('div', { class: 'pw-status-text' }, [ _('Google Connection'), E('br'), googleSpan ])
				]),
				E('div', { class: 'pw-status-card clickable', click: makeChecker(githubSpan, 'https://github.com') }, [
					E('img', { src: L.resource('passwall2/icons/github.png'), draggable: 'false' }),
					E('div', { class: 'pw-status-text' }, [ _('GitHub Connection'), E('br'), githubSpan ])
				])
			])
		]);
	},

	renderFaq() {
		const hideUrl = window.location.origin + pw.url('hide');
		const showUrl = window.location.origin + pw.url('show');
		return E('div', { style: 'padding:0.5rem 0;' }, [
			E('ul', { class: 'pw-faq-list' }, [
				E('b', { class: 'pw-faq-title' }, _('DNS related issues:')),
				E('li', {}, '1. ' + _("Certain browsers such as Chrome have built-in DNS service, which may affect DNS resolution settings. You can go to 'Settings -> Privacy and security -> Use secure DNS' menu to turn it off.")),
				E('li', {}, [
					'2. ' + _('If you are unable to access the internet after reboot, please try clearing the cache of your terminal devices (make sure to close all open browser application windows first, this step is especially important):'),
					E('ul', {}, [
						E('li', {}, "◦ " + _("For Windows systems, open Command Prompt and run the command 'ipconfig /flushdns'.")),
						E('li', {}, "◦ " + _("For Mac systems, open Terminal and run the command 'sudo killall -HUP mDNSResponder'.")),
						E('li', {}, "◦ " + _('For mobile devices, you can clear it by reconnecting to the network, such as toggling Airplane Mode and reconnecting to WiFi.'))
					])
				]),
				E('li', {}, '3. ' + _("Please make sure your device's network settings point both the DNS server and default gateway to this router, to ensure DNS queries are properly routed."))
			]),
			E('div', { style: 'margin-top:1rem;' }, [
				E('div', { style: 'margin-bottom:0.5rem;' }, [
					E('a', {
						href: '#',
						style: 'font-weight:700;text-decoration:underline;',
						click(ev) {
							ev.preventDefault();
							if (confirm(_('Are you sure to hide?'))) window.location.href = pw.url('hide');
						}
					}, _('Hide in main menu:')),
					E('br'),
					_('Browser access: ') + hideUrl
				]),
				E('div', {}, [
					E('span', { style: 'font-weight:700;text-decoration:underline;' }, _('Show in main menu:')),
					E('br'),
					_('Browser access: ') + showUrl
				])
			])
		]);
	},

	renderMaintain() {
		const openRestoreModal = () => {
			const fileInput = E('input', { type: 'file', class: 'cbi-input-file', accept: '.tar.gz' });
			const uploadBtn = E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click() {
					const file = fileInput.files && fileInput.files[0];
					if (!file) { alert(_('Please select a file first.')); return; }
					if (!file.name.endsWith('.tar.gz')) { alert(_('Invalid file type. Please upload a .tar.gz file.')); fileInput.value = ''; return; }
					if (file.size > 10 * 1024 * 1024) { alert(_('File size exceeds 10MB limit.')); fileInput.value = ''; return; }
					uploadBtn.disabled = true;
					const reader = new FileReader();
					reader.onload = async (e) => {
						try {
							const bytes = new Uint8Array(e.target.result);
							let bin = '';
							for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
							const b64 = btoa(bin);
							const targetSize = 64 * 1024;
							let chunkSize = Math.floor(targetSize * 4 / 3);
							chunkSize += (4 - (chunkSize % 4)) % 4;
							const total = Math.ceil(b64.length / chunkSize);
							for (let idx = 0; idx < total; idx++) {
								const chunk = b64.slice(idx * chunkSize, (idx + 1) * chunkSize);
								const resp = await pw.restoreBackup(file.name, chunk, idx, total);
								if (!resp || resp.status !== 'success') {
									throw new Error((resp && resp.message) || _('Upload failed'));
								}
								uploadBtn.textContent = _('Uploading...') + ' ' + Math.floor(((idx + 1) / total) * 100) + '%';
							}
							ui.hideModal();
							window.location.href = pw.url('log');
						} catch (err) {
							alert(err.message);
							uploadBtn.disabled = false;
							uploadBtn.textContent = _('UL Restore');
						}
					};
					reader.readAsArrayBuffer(file);
				}
			}, _('UL Restore'));

			ui.showModal(_('Restore Backup File'), [
				E('div', { style: 'margin:1rem 0;' }, [ fileInput ]),
				E('div', { class: 'right' }, [
					E('button', { type: 'button', class: 'btn', click: ui.hideModal }, _('Cancel')),
					' ',
					uploadBtn
				])
			]);
		};

		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, _('Backup and Restore')),
			E('p', {}, [
				_('Backup or Restore Client and Server Configurations.'),
				E('br'),
				E('span', { class: 'pw-red' }, _('Note: Restoring configurations across different versions may cause compatibility issues.'))
			]),
			E('div', { class: 'pw-btn-row', style: 'margin-top:0.75rem;' }, [
				E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-save',
					click() {
						pw.createBackup().then(res => {
							if (!res || res.code !== 1 || !res.data) {
								alert(_('Backup failed!'));
								return;
							}
							pw.downloadBlob(pw.b64ToBlob(res.data, 'application/gzip'), res.filename || 'passwall2-backup.tar.gz');
						}).catch(() => alert(_('Backup failed!')));
					}
				}, _('DL Backup')),
				E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-apply',
					click: openRestoreModal
				}, _('RST Backup')),
				E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-reset',
					click() {
						if (!confirm(_('Do you want to restore the client to default settings?'))) return;
						setTimeout(() => {
							if (!confirm(_('Are you sure you want to restore the client to default settings?'))) return;
							pw.resetConfig().then(() => { window.location.href = pw.url('log'); });
						}, 300);
					}
				}, _('Do Reset'))
			])
		]);
	},

	render(data) {
		const env = data[1] || {};
		const validRes = data[2] || {};
		const nodesTable = validRes.nodes || [];
		const nodeList = validRes.node_list || {};
		const normalIds = {};
		(nodeList.normal_list || []).forEach(n => { normalIds[n.id] = true; });
		const hasUsable = ((nodeList.normal_list || []).length > 0 || (nodeList.iface_list || []).length > 0);
		const shuntIds = new Set((nodeList.shunt_list || []).map(n => n.id));

		const previewNode = pw.getQueryParam('pw_node');
		const hasPreviewNode = !!(previewNode && shuntIds.has(previewNode));
		const activeNodeId = hasPreviewNode ? previewNode : (uci.get('passwall2', '@global[0]', 'node') || '');
		const activeNode = activeNodeId ? (uci.get('passwall2', activeNodeId) || {}) : {};
		const isShunt = (env.has_singbox || env.has_xray) && hasUsable && activeNode.protocol === '_shunt';
		const isSingbox = activeNode.type === 'sing-box';
		const previewGroup = pw.getQueryParam('pw_shunt_group');

		const m = new form.Map('passwall2');
		const origSave = m.save;
		m.save = function() {
			return origSave.apply(this, arguments).then(res => {
				pw.replaceQueryParams({ pw_node: null, pw_shunt_group: null });
				return res;
			});
		};
		let renderedMapEl = null;
		const setShuntTabVisible = (visible) => {
			if (!renderedMapEl) return;
			renderedMapEl.querySelectorAll('[data-tab="Shunt"]').forEach(el => {
				el.style.display = visible ? '' : 'none';
			});
		};
		const s = m.section(form.NamedSection, '@global[0]', 'global');
		s.tab('Main', _('Main'));
		if (isShunt) s.tab('Shunt', _('Shunt Rule'));
		s.tab('DNS', _('DNS'));
		s.tab('log', _('Log'));
		s.tab('faq', 'FAQ');
		s.tab('maintain', _('Maintain'));

		// Main tab
		let o = s.taboption('Main', form.Flag, 'enabled', _('Main switch'));
		o.rmempty = false;

		const mainNodeItems = nodesHelper.buildGroupedItems(hasUsable ? nodesTable : [], {
			staticItems: [ { value: '', label: _('Close') } ]
		});
		const nodeOpt = s.taboption('Main', widgets.PWNodeListValue, 'node', _('Node'));
		nodeOpt.setItems(mainNodeItems);
		nodeOpt.showEdit = true;
		nodeOpt.showLog = { type: 'redir', id: 'acl_default' };
		nodeOpt.cfgvalue = () => activeNodeId;
		if (hasPreviewNode) nodeOpt.forcewrite = true;
		nodeOpt.onNodeChange = (newVal) => {
			if (shuntIds.has(newVal) && newVal !== activeNodeId) {
				pw.go('settings', { pw_node: newVal });
			} else if (isShunt) {
				setShuntTabVisible(newVal === activeNodeId);
			}
		};

		if (isShunt) {
			widgets.buildShuntOptions({
				s,
				tab: 'Shunt',
				nodeId: activeNodeId,
				shuntGroup: previewGroup !== null ? previewGroup : undefined,
				env,
				nodesList: nodeList,
				normalIds,
				onGroupChange(newGrp) {
					pw.go('settings', { pw_node: activeNodeId, pw_shunt_group: newGrp });
				}
			});
		} else if ((env.has_singbox || env.has_xray) && nodesTable.length > 0 && !hasUsable) {
			const tip = s.taboption('Main', form.DummyValue, '_no_nodes', ' ');
			tip.rawhtml = true;
			tip.cfgvalue = () => '<span style="color:#fb6340;">' + _('There are no available nodes, please add or subscribe nodes first.') + '</span>';
		}

		if (env.has_tproxy) {
			o = s.taboption('Main', form.Flag, 'localhost_proxy', _('Localhost Proxy'), _('When selected, localhost can transparent proxy.'));
			o.default = '1';
			o.rmempty = false;

			o = s.taboption('Main', form.Flag, 'client_proxy', _('Client Proxy'), _('When selected, devices in LAN can transparent proxy. Otherwise, it will not be proxy. But you can still use access control to allow the designated device to proxy.'));
			o.default = '1';
			o.rmempty = false;
		} else {
			const missingHtml = '<input type="checkbox" disabled /> <span style="color:#fb6340;">' + _('Missing components, transparent proxy is unavailable.') + '</span>';
			let d1 = s.taboption('Main', form.DummyValue, '_no_lp', _('Localhost Proxy'));
			d1.rawhtml = true; d1.cfgvalue = () => missingHtml;
			let d2 = s.taboption('Main', form.DummyValue, '_no_cp', _('Client Proxy'));
			d2.rawhtml = true; d2.cfgvalue = () => missingHtml;
		}

		o = s.taboption('Main', form.Value, 'node_socks_port', _('Node') + ' Socks ' + _('Listen Port'));
		o.default = '1070';
		o.datatype = 'port';
		o.depends({ node: '', '!reverse': true });

		o = s.taboption('Main', form.Flag, 'node_socks_bind_local', _('Node') + ' Socks ' + _('Bind Local'), _('When selected, it can only be accessed localhost.'));
		o.default = '1';
		o.depends({ node: '', '!reverse': true });

		// DNS tab
		o = s.taboption('DNS', form.ListValue, 'direct_dns_protocol', _('Direct DNS Protocol'));
		o.value('', _('Auto'));
		o.value('udp', 'UDP');

		o = s.taboption('DNS', form.Value, 'direct_dns', _('Direct DNS'));
		o.datatype = 'or(ipaddr,ipaddrport(1))';
		o.default = '223.5.5.5';
		[ '223.5.5.5', '223.6.6.6', '114.114.114.114', '119.29.29.29', '180.76.76.76' ].forEach(d => o.value(d));
		o.depends('direct_dns_protocol', 'tcp');
		o.depends('direct_dns_protocol', 'udp');

		o = s.taboption('DNS', form.ListValue, 'direct_dns_query_strategy', _('Direct Query Strategy'));
		o.default = 'UseIP';
		[ 'UseIP', 'UseIPv4', 'UseIPv6' ].forEach(v => o.value(v));

		o = s.taboption('DNS', form.ListValue, 'remote_dns_protocol', _('Remote DNS Protocol'));
		o.value('tcp', 'TCP');
		o.value('doh', 'DoH');
		o.value('udp', 'UDP');
		if (isSingbox) {
			o.value('tls', 'TLS(DoT)');
			o.value('quic', 'QUIC(DoQ)');
			o.value('http3', 'HTTP3(DoH3)');
		}

		o = s.taboption('DNS', form.Value, 'remote_dns', _('Remote DNS'));
		o.datatype = 'or(ipaddr,ipaddrport(1))';
		o.default = '1.1.1.1';
		o.value('1.1.1.1', '1.1.1.1 (CloudFlare)');
		o.value('1.1.1.2', '1.1.1.2 (CloudFlare-Security)');
		o.value('8.8.4.4', '8.8.4.4 (Google)');
		o.value('8.8.8.8', '8.8.8.8 (Google)');
		o.value('9.9.9.9', '9.9.9.9 (Quad9-Recommended)');
		o.value('149.112.112.112', '149.112.112.112 (Quad9-Recommended)');
		o.value('208.67.220.220', '208.67.220.220 (OpenDNS)');
		o.value('208.67.222.222', '208.67.222.222 (OpenDNS)');
		[ 'tcp', 'udp', 'quic', 'tls' ].forEach(p => o.depends('remote_dns_protocol', p));

		o = s.taboption('DNS', form.Value, 'remote_dns_doh', _('Remote DNS DoH'));
		o.default = 'https://1.1.1.1/dns-query';
		o.value('https://1.1.1.1/dns-query', 'CloudFlare');
		o.value('https://1.1.1.2/dns-query', 'CloudFlare-Security');
		o.value('https://8.8.4.4/dns-query', 'Google 8844');
		o.value('https://8.8.8.8/dns-query', 'Google 8888');
		o.value('https://9.9.9.9/dns-query', 'Quad9-Recommended 9.9.9.9');
		o.value('https://149.112.112.112/dns-query', 'Quad9-Recommended 149.112.112.112');
		o.value('https://208.67.222.222/dns-query', 'OpenDNS');
		o.value('https://dns.adguard.com/dns-query,94.140.14.14', 'AdGuard');
		o.value('https://doh.libredns.gr/dns-query,116.202.176.26', 'LibreDNS');
		o.value('https://doh.libredns.gr/ads,116.202.176.26', 'LibreDNS (No Ads)');
		o.validate = (sid, v) => val.validateDoH(v, true);
		o.depends('remote_dns_protocol', 'doh');
		o.depends('remote_dns_protocol', 'http3');

		o = s.taboption('DNS', form.Value, 'remote_dns_client_ip', _('Remote DNS EDNS Client Subnet'),
			_('Notify the DNS server when the DNS query is notified, the location of the client (cannot be a private IP address).') + '<br>' +
			_('This feature requires the DNS server to support the Edns Client Subnet (RFC7871).'));
		o.datatype = 'ipaddr';

		o = s.taboption('DNS', form.ListValue, 'remote_dns_detour', _('Remote DNS Outbound'));
		o.default = 'remote';
		o.value('remote', _('Remote'));
		o.value('direct', _('Direct'));

		if (!isShunt) {
			o = s.taboption('DNS', form.Flag, 'remote_fakedns', 'FakeDNS', _('Use FakeDNS work in the domain that proxy.'));
			o.default = '0';
			o.rmempty = false;
		}

		o = s.taboption('DNS', form.ListValue, 'remote_dns_query_strategy', _('Remote Query Strategy'));
		o.default = 'UseIPv4';
		[ 'UseIP', 'UseIPv4', 'UseIPv6' ].forEach(v => o.value(v));

		if (isSingbox) {
			o = s.taboption('DNS', form.Value, 'remote_rewrite_ttl', _('Remote DNS') + ' TTL');
			o.datatype = 'min(1)';
			o.default = '30';
		}

		o = s.taboption('DNS', widgets.PWTextValue, 'dns_hosts', _('Domain Override'));
		o.rows = 5;
		o.wrap = 'off';

		o = s.taboption('DNS', form.Flag, 'dns_redirect', _('DNS Redirect'), _('Force special DNS server to need proxy devices.'));
		o.default = '1';
		o.rmempty = false;

		const preferNft = uci.get('passwall2', '@global_forwarding[0]', 'prefer_nft') === '1';
		const setTitle = preferNft ? _('Clear NFTSET') : _('Clear IPSET');
		o = s.taboption('DNS', form.Button, '_clear_ipset', setTitle, _('Try this feature if the rule modification does not take effect.'));
		o.inputtitle = setTitle;
		o.inputstyle = 'remove';
		o.onclick = () => pw.flushSet(true).then(() => { window.location.href = pw.url('log'); });

		// Log tab
		o = s.taboption('log', form.Flag, 'log_node', _('Enable Node Log'));
		o.default = '1';
		o.rmempty = false;

		o = s.taboption('log', form.ListValue, 'loglevel', _('Log Level'));
		o.default = 'warn';
		[ 'debug', 'info', 'warn', 'error' ].forEach(v => o.value(v));

		o = s.taboption('log', form.DummyValue, '_log_file', _('Log File'));
		o.rawhtml = true;
		o.depends('log_node', '1');
		o.renderWidget = () => E('div', { class: 'pw-btn-row' }, [
			E('code', {}, (env.tmp_path || '/tmp/etc/passwall2') + '/acl/acl_default.log'),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click: () => pw.openLogViewer('redir', 'acl_default')
			}, _('View Log'))
		]);

		// FAQ & Maintain tabs
		const faqOpt = s.taboption('faq', form.DummyValue, '_faq');
		faqOpt.rawhtml = true;
		faqOpt.renderWidget = () => this.renderFaq();

		const maintainOpt = s.taboption('maintain', form.DummyValue, '_maintain');
		maintainOpt.rawhtml = true;
		maintainOpt.renderWidget = () => this.renderMaintain();

		// Socks section
		const sEnable = s.taboption('Main', form.Flag, 'socks_enabled', 'Socks ' + _('Main switch'));
		sEnable.rmempty = false;

		const s2 = m.section(form.TableSection, 'socks', _('Socks Config'));
		s2.anonymous = true;
		s2.addremove = true;
		s2.sortable = true;
		s2.handleAdd = () => {
			pw.genRandomCharRpc(5).then(res => {
				const uid = 'socks_' + (res && res.result ? res.result : pw.genRandomChar(5));
				uci.add('passwall2', 'socks', uid);
				uci.set('passwall2', uid, 'enabled', '1');
				return uci.save().then(() => { window.location.href = pw.url('socks_config', { id: uid }); });
			});
		};
		s2.extedit = (sid) => pw.url('socks_config', { id: sid });
		widgets.attachExternalEdit(s2, (sid) => pw.url('socks_config', { id: sid }));
		s2.handleRemove = (sid) => {
			uci.sections('passwall2', 'nodes').forEach(n => {
				[ 'urltest_node', 'balancing_node' ].forEach(opt => {
					const vals = uci.get('passwall2', n['.name'], opt);
					if (Array.isArray(vals) && vals.includes(sid)) {
						uci.set('passwall2', n['.name'], opt, vals.filter(x => x !== sid));
					}
				});
				if (uci.get('passwall2', n['.name'], 'fallback_node') === sid)
					uci.unset('passwall2', n['.name'], 'fallback_node');
			});
			uci.remove('passwall2', sid);
		};

		o = s2.option(form.Flag, 'enabled', _('Enable'));
		o.default = '1';
		o.rmempty = false;

		const socksItems = nodesHelper.buildGroupedItems(hasUsable ? nodesTable : []);
		const sNode = s2.option(widgets.PWNodeListValue, 'node', _('Socks Node'));
		sNode.setItems(socksItems);
		sNode.showEdit = true;
		sNode.showLog = (sid) => ({ type: 'socks', id: sid });

		const nowNodeOpt = s2.option(form.DummyValue, '_now_node', _('Current Node'));
		nowNodeOpt.rawhtml = true;
		nowNodeOpt.cfgvalue = (sid) => {
			const cid = (env.cache_vars || {})[sid];
			if (!cid) return '';
			const n = uci.get('passwall2', cid);
			return n ? nodesHelper.getNodeRemarks(n) : '';
		};

		const portStatusOpt = s2.option(form.DummyValue, '_port_status', _('Port Status'));
		const socksBadges = {};
		portStatusOpt.renderWidget = (sid) => {
			const socksPort = uci.get('passwall2', sid, 'port') || '0';
			const httpPort = uci.get('passwall2', sid, 'http_port') || '0';
			const sSpan = E('span', {}, '…');
			const hSpan = E('span', {}, '…');
			socksBadges[sid] = { sSpan, hSpan };
			return E('div', { style: 'white-space:nowrap;' }, [
				sSpan, ' SOCKS: ' + socksPort, E('br'),
				hSpan, ' HTTP: ' + httpPort
			]);
		};

		return m.render().then(mapEl => {
			renderedMapEl = mapEl;
			const nodeLbl = mapEl.querySelector('[id^="cbi-passwall2-"][id$="-node"] > label.cbi-value-title');
			if (nodeLbl) nodeLbl.style.color = '#fb6340';
			const root = E('div', {}, [ this.renderStatusCards(), mapEl ]);
			Object.keys(socksBadges).forEach((sid, idx) => {
				pw.socksStatus(idx, sid).then(res => {
					const b = socksBadges[sid];
					if (!b || !res) return;
					b.sSpan.textContent = res.socks_status ? '✓' : '✕';
					b.sSpan.className = res.socks_status ? 'pw-green' : 'pw-red';
					b.hSpan.textContent = res.http_status ? '✓' : '✕';
					b.hSpan.className = res.http_status ? 'pw-green' : 'pw-red';
				});
			});
			return root;
		});
	}
});
