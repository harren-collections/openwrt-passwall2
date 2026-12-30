'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getRuleStatus(),
			pw.getShuntRules()
		]);
	},

	renderShuntRuleSection(rules) {
		const grouped = {};
		if (rules && rules.length) {
			rules.forEach(r => {
				const g = (r.group && r.group !== '') ? r.group : 'default';
				if (!grouped[g]) grouped[g] = [];
				grouped[g].push(r);
			});
		} else {
			grouped['default'] = [];
		}
		const groupNames = Object.keys(grouped);
		let activeGroup = groupNames[0] || 'default';

		const tabsEl = E('ul', { class: 'pw-tabs' });
		const bodyEl = E('div');
		const groupOrders = {};

		const renderTabs = () => {
			tabsEl.innerHTML = '';
			bodyEl.innerHTML = '';
			groupNames.forEach(g => {
				const display = g === 'default' ? _('default') : g;
				const li = E('li', {
					class: 'pw-tab' + (g === activeGroup ? ' active' : ''),
					click() {
						activeGroup = g;
						renderTabs();
					}
				}, [
					display,
					E('span', { class: 'pw-tab-count' }, '| ' + grouped[g].length)
				]);
				tabsEl.appendChild(li);

				if (g !== activeGroup) return;

				const tbody = E('tbody');
				const list = grouped[g];

				const syncOrder = () => {
					const ids = Array.from(tbody.querySelectorAll('tr[data-sid]')).map(tr => tr.getAttribute('data-sid'));
					groupOrders[g] = ids;
					pw.reorderSections('passwall2', ids);
				};

				list.forEach(item => {
					const id = item['.name'];
					const tr = E('tr', { class: 'tr', 'data-sid': id }, [
						E('td', { class: 'td' }, [ E('b', {}, id) ]),
						E('td', { class: 'td' }, item.remarks || ''),
						E('td', { class: 'td' }, [
							E('div', { class: 'pw-actions-cell' }, [
								E('button', {
									type: 'button',
									class: 'btn cbi-button',
									click() {
										const first = tbody.querySelector('tr[data-sid]');
										if (first && first !== tr) {
											tbody.insertBefore(tr, first);
											syncOrder();
										}
									}
								}, _('To Top')),
								E('button', {
									type: 'button',
									class: 'btn cbi-button cbi-button-edit',
									click() { window.location.href = pw.url('shunt_rules', { id }); }
								}, _('Edit')),
								E('button', {
									type: 'button',
									class: 'btn cbi-button cbi-button-remove',
									click() {
										if (!confirm(_('Delete') + ': ' + id + ' ?')) return;
										pw.deleteSelectShuntRules([ id ], true).then(() => window.location.reload());
									}
								}, _('Delete')),
								E('span', { class: 'pw-drag-handle', title: _('Drag to reorder') }, '⠿')
							])
						])
					]);
					tbody.appendChild(tr);
				});

				const addInput = E('input', { type: 'text', class: 'cbi-input-text', placeholder: _('Rule ID') });
				const addBtn = E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-add',
					click() {
						const name = addInput.value.trim();
						if (name.length < 2) {
							alert(_('Please enter a rule ID (at least 2 characters).'));
							return;
						}
						pw.addShuntRule(name, g).then(res => {
							if (res && res.code === 1 && res.data && res.data.uid) {
								window.location.href = pw.url('shunt_rules', { id: res.data.uid });
							} else {
								alert((res && res.data && res.data.message) || _('Save failed!'));
							}
						});
					}
				}, _('Add'));

				const table = E('table', { class: 'table pw-table-responsive' }, [
					E('thead', {}, [
						E('tr', { class: 'tr cbi-section-table-titles' }, [
							E('th', { class: 'th', style: 'width:30%' }, 'ID'),
							E('th', { class: 'th', style: 'width:35%' }, _('Remarks')),
							E('th', { class: 'th', style: 'text-align:right;' }, _('Actions'))
						])
					]),
					tbody
				]);

				bodyEl.appendChild(E('div', { style: 'margin-top:0.5rem;' }, [
					table,
					E('div', { class: 'pw-btn-row', style: 'margin-top:0.75rem;' }, [ addInput, addBtn ])
				]));

				widgets.initSortableTable(table, {
					onOrderChange: (ids) => {
						groupOrders[g] = ids;
						pw.reorderSections('passwall2', ids);
					}
				});
			});
		};

		renderTabs();

		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, 'Sing-Box/Xray ' + _('Shunt Rule')),
			E('p', { style: 'color:#fb6340;' }, _('Please note attention to the priority, the higher the order, the higher the priority.')),
			tabsEl,
			bodyEl
		]);
	},

	render(data) {
		const ruleStatus = data[1] || {};
		const rules = (data[2] && data[2].rules) || [];
		const weekOpts = nodesHelper.buildWeekModeOptions(true);
		const timeOpts = nodesHelper.buildTimeOptions();

		const m = new form.Map('passwall2');
		const s = m.section(form.NamedSection, '@global_rules[0]', 'global_rules', _('Rule status'));

		let o = s.option(form.Value, 'geoip_url', _('GeoIP Update URL'));
		o.value('https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geoip.dat', _('Loyalsoldier/geoip'));
		o.value('https://github.com/MetaCubeX/meta-rules-dat/releases/latest/download/geoip.dat', _('MetaCubeX/geoip'));
		o.value('https://github.com/Chocolate4U/Iran-v2ray-rules/releases/latest/download/geoip.dat', _('Chocolate4U/geoip (IR)'));
		o.value('https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geoip.dat', _('runetfreedom/geoip (RU)'));
		o.default = 'https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geoip.dat';

		o = s.option(form.Value, 'geosite_url', _('Geosite Update URL'));
		o.value('https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geosite.dat', _('Loyalsoldier/geosite'));
		o.value('https://github.com/MetaCubeX/meta-rules-dat/releases/latest/download/geosite.dat', _('MetaCubeX/geosite'));
		o.value('https://github.com/Chocolate4U/Iran-v2ray-rules/releases/latest/download/geosite.dat', _('Chocolate4U/geosite (IR)'));
		o.value('https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geosite.dat', _('runetfreedom/geosite (RU)'));
		o.default = 'https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geosite.dat';

		o = s.option(form.Value, 'gh_proxy_url', _('GitHub Proxy'));
		o.default = '';
		nodesHelper.getGhProxies().forEach(([ k, l ]) => o.value(k, l));

		o = s.option(form.Value, 'v2ray_location_asset', _('Location of Geo rule files'), _('This variable specifies a directory where geoip.dat and geosite.dat files are.'));
		o.default = '/usr/share/v2ray/';
		o.placeholder = '/usr/share/v2ray/';
		o.rmempty = false;

		o = s.option(form.ListValue, 'update_week_mode', _('Auto Update Mode'));
		weekOpts.forEach(([ k, l ]) => o.value(k, l));

		o = s.option(form.ListValue, 'update_time_mode', _('Update Time'));
		timeOpts.forEach(([ k, l ]) => o.value(k, l));
		o.default = '0:00';
		o.datatype = 'timehhmm';
		[ '0', '1', '2', '3', '4', '5', '6', '7' ].forEach(d => o.depends('update_week_mode', d));

		o = s.option(form.ListValue, 'update_interval_mode', _('Update Interval(hour)'));
		for (let t = 1; t <= 24; t++) o.value(String(t), t + ' ' + _('hour'));
		o.default = '2';
		o.depends('update_week_mode', '8');
		o.rmempty = true;

		o = s.option(form.DummyValue, '_update_opts', _('Update Options'));
		o.renderWidget = () => {
			const makeCb = (opt, label) => {
				const cb = E('input', {
					type: 'checkbox',
					checked: uci.get('passwall2', '@global_rules[0]', opt) === '1' ? '' : null,
					change() { uci.set('passwall2', '@global_rules[0]', opt, cb.checked ? '1' : '0'); }
				});
				return E('label', { style: 'display:inline-flex;align-items:center;gap:4px;margin-right:1rem;' }, [ cb, label ]);
			};
			const cbGeoip = makeCb('geoip_update', 'geoip');
			const cbGeosite = makeCb('geosite_update', 'geosite');
			const updateBtn = E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click() {
					const targets = [];
					if (cbGeoip.querySelector('input').checked) targets.push('geoip');
					if (cbGeosite.querySelector('input').checked) targets.push('geosite');
					if (!targets.length) { alert(_('Please select at least one rule.')); return; }
					updateBtn.disabled = true;
					updateBtn.textContent = _('Updating...');
					pw.updateRules(targets.join(',')).then(res => {
						if (res && res.code === 1) window.location.href = pw.url('log');
						else {
							alert(_('Error'));
							updateBtn.disabled = false;
							updateBtn.textContent = _('Manually update');
						}
					});
				}
			}, _('Manually update'));

			const btns = [ updateBtn ];
			const makeRollback = (type, label) => {
				const btn = E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-reset',
					click() {
						btn.disabled = true;
						btn.textContent = _('Rollbacking...');
						pw.rollbackRules(type).then(res => {
							if (res && res.code === 1) {
								alert(_('Success'));
								btn.remove();
							} else {
								alert(_('Error'));
								btn.disabled = false;
								btn.textContent = label;
							}
						});
					}
				}, label);
				return btn;
			};
			if (ruleStatus.has_old_geoip) btns.push(makeRollback('geoip', _('Rollback') + ' GeoIP'));
			if (ruleStatus.has_old_geosite) btns.push(makeRollback('geosite', _('Rollback') + ' Geosite'));

			return E('div', {}, [
				E('div', { style: 'margin-bottom:0.5rem;' }, [ cbGeoip, cbGeosite ]),
				E('div', { class: 'pw-btn-row' }, btns)
			]);
		};

		return m.render().then(mapEl => E('div', {}, [ mapEl, this.renderShuntRuleSection(rules) ]));
	}
});
