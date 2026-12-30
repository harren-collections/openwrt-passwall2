'use strict';
'require view';
'require form';
'require uci';
'require ui';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

function formatNodeRemarks(o) {
	const remarks = o.remarks || '';
	let type = o.type || '';
	if (type === 'sing-box' || type === 'Xray') {
		const proto = o.protocol || '';
		const map = {
			_balancing: _('Balancing'),
			_urltest: 'URLTest',
			_shunt: _('Shunt'),
			_iface: _('Interface'),
			_custom: 'JSON',
			vmess: 'VMess',
			vless: 'VLESS',
			shadowsocks: 'SS',
			shadowsocksr: 'SSR',
			wireguard: 'WG',
			hysteria: 'HY',
			hysteria2: 'HY2',
			anytls: 'AnyTLS',
			ssh: 'SSH'
		};
		const p = map[proto] || (proto ? proto.charAt(0).toUpperCase() + proto.slice(1) : '');
		if (type === 'sing-box') type = 'Sing-Box';
		type = (type + ' ' + p).trim();
	}
	if ((o.type === 'Hysteria2' || o.protocol === 'hysteria2') && o.hysteria2_realms)
		return type + ' Realm：' + remarks;
	return type + '：' + remarks;
}

function getTypeKey(o) {
	const t = o.type || '';
	const p = o.protocol || '';
	return p ? (t + ' ' + p) : t;
}

function parseLatency(text) {
	const m = /^(\d+(?:[.,]\d+)?)\s*(ms|s)?$/i.exec(String(text || '').trim());
	if (!m) return null;
	let v = parseFloat(m[1].replace(',', '.'));
	if (isNaN(v)) return null;
	if (m[2] && m[2].toLowerCase() === 's') v *= 1000;
	return v;
}

function cleanPingCache() {
	try {
		const now = Date.now();
		for (let i = localStorage.length - 1; i >= 0; i--) {
			const k = localStorage.key(i);
			if (k && (k.startsWith('icmp:') || k.startsWith('tcping:'))) {
				try {
					const v = JSON.parse(localStorage.getItem(k));
					if (!(v && v.savetime && (now - v.timestamp) < v.savetime))
						localStorage.removeItem(k);
				} catch (e) {
					localStorage.removeItem(k);
				}
			}
		}
	} catch (e) {}
}

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getNode(),
			pw.getNowUseNode()
		]);
	},

	render(data) {
		const allNodes = (data[1] && data[1].nodes) || [];
		const nowUseId = (data[2] && data[2].global) || '';
		let autoDetect = uci.get('passwall2', '@global_other[0]', 'auto_detection_time') || '0';
		let showInfo = uci.get('passwall2', '@global_other[0]', 'show_node_info') || '0';

		const globalNodeId = uci.get('passwall2', '@global[0]', 'node') || '';
		const shuntRuleList = [];
		if (globalNodeId && uci.get('passwall2', globalNodeId, 'protocol') === '_shunt') {
			const sGrp = uci.get('passwall2', globalNodeId, 'shunt_group') || '';
			uci.sections('passwall2', 'shunt_rules').forEach(r => {
				if ((r.group || '') === sGrp && r.remarks) shuntRuleList.push(r);
			});
			shuntRuleList.push({ '.name': 'default_node', remarks: _('Default') });
		}

		// Top options form
		const m = new form.Map('passwall2');
		const sOpt = m.section(form.NamedSection, '@global_other[0]', 'global_other');

		let o = sOpt.option(form.ListValue, 'auto_detection_time', _('Automatic detection delay'));
		o.value('0', _('Close'));
		o.value('icmp', 'Ping');
		o.value('tcping', 'TCP Ping');
		o.onchange = (ev, sid, v) => {
			autoDetect = v;
			pw.saveNodeListOpt('auto_detection_time', v).then(() => rebuildList());
		};

		o = sOpt.option(form.Flag, 'show_node_info', _('Show server address and port'));
		o.default = '0';
		o.onchange = (ev, sid, v) => {
			showInfo = v;
			pw.saveNodeListOpt('show_node_info', v).then(() => pw.getNode().then(res => {
				currentNodes = (res && res.nodes) || currentNodes;
				rebuildList();
			}));
		};

		o = sOpt.option(form.Value, 'url_test_url', _('URL Test Address'));
		nodesHelper.getProbeUrls().forEach(([ k, l ]) => o.value(k, l));
		o.default = 'https://www.google.com/generate_204';
		o.onchange = (ev, sid, v) => {
			if (v) pw.saveNodeListOpt('url_test_url', v);
		};

		o = sOpt.option(form.Flag, 'bypass_node', _('Bypass nodes'), _('Bypass nodes to avoid double proxying.'));
		o.default = '1';

		// State
		let currentNodes = allNodes.slice();
		let pendingOrders = {};
		let activeGroup = 'default';
		let pingCancelled = false;
		const listContainer = E('div', { id: 'pw-node-list-root' });
		const groupList = () => {
			const set = new Set([ 'default' ]);
			currentNodes.forEach(n => { if (n.group) set.add(n.group); });
			return Array.from(set);
		};

		const buildGroupSelect = (initial) => {
			const groups = groupList();
			const sel = E('select', { class: 'cbi-input-select', style: 'min-width:160px;' },
				groups.map(g => E('option', { value: g, selected: g === initial ? '' : null }, g === 'default' ? _('default') : g))
			);
			sel.appendChild(E('option', { value: '__custom__' }, '-- ' + _('custom') + ' --'));
			const customInp = E('input', {
				type: 'text',
				class: 'cbi-input-text',
				placeholder: _('New group name'),
				style: 'display:none;min-width:160px;'
			});
			sel.addEventListener('change', () => {
				customInp.style.display = sel.value === '__custom__' ? '' : 'none';
				if (sel.value === '__custom__') customInp.focus();
			});
			return {
				node: E('div', { class: 'pw-btn-row' }, [ sel, customInp ]),
				getValue: () => {
					if (sel.value === '__custom__') {
						const raw = customInp.value.trim();
						if (!raw) return 'default';
						const hit = groups.find(g => g.toLowerCase() === raw.toLowerCase());
						return hit || raw;
					}
					return sel.value || 'default';
				}
			};
		};

		const getSelectedIds = () => {
			const cbs = listContainer.querySelectorAll('input.pw-node-select:checked');
			const ids = [];
			cbs.forEach(cb => {
				const tr = cb.closest('tr');
				if (tr && !tr.classList.contains('pw-row-hidden')) ids.push(cb.getAttribute('data-id'));
			});
			return ids;
		};

		const openAddLinkModal = () => {
			const ta = E('textarea', { class: 'cbi-input-textarea pw-mono', rows: 9, style: 'width:100%;box-sizing:border-box;' });
			const grp = buildGroupSelect(activeGroup);
			const btn = E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-add',
				click: async () => {
					let link = ta.value.replace(/\t/g, '').replace(/\r\n|\r/g, '\n').replace(/<[^>]*>/g, '').trim();
					if (!link) { ta.focus(); return; }
					link = val.decodeIfBase64(link);
					if (!link.includes('://')) {
						alert(_('Please enter the correct link.'));
						return;
					}
					const group = grp.getValue();
					btn.disabled = true;
					ui.showModal(_('Processing, please wait…'), [ E('p', { class: 'spinning' }, _('Adding nodes...')) ]);
					try {
						const chunkSize = 1000;
						const total = Math.ceil(link.length / chunkSize);
						for (let i = 0; i < total; i++) {
							await pw.linkAddNode(link.slice(i * chunkSize, (i + 1) * chunkSize), i, total, group);
						}
						window.location.reload();
					} catch (e) {
						ui.hideModal();
						alert(_('Network Error'));
					}
				}
			}, _('Add'));

			ui.showModal(_('Add the node via the link'), [
				ta,
				E('p', { class: 'pw-red', style: 'text-align:center;margin:6px 0;' }, _('Enter share links, one per line. Subscription links are not supported!')),
				E('div', { class: 'pw-btn-row', style: 'justify-content:center;margin:10px 0;' }, [
					E('label', {}, _('Group Name')),
					grp.node
				]),
				E('div', { class: 'right' }, [
					E('button', { type: 'button', class: 'btn', click: ui.hideModal }, _('Close')),
					' ',
					btn
				])
			]);
			setTimeout(() => ta.focus(), 0);
		};

		const openReassignModal = () => {
			const ids = getSelectedIds();
			if (!ids.length) { alert(_('You no select nodes !')); return; }
			const grp = buildGroupSelect(activeGroup);
			ui.showModal(_('Reassign Node Group'), [
				E('div', { class: 'pw-btn-row', style: 'justify-content:center;margin:12px 0;' }, [
					E('label', {}, _('Group Name')),
					grp.node
				]),
				E('div', { class: 'right' }, [
					E('button', { type: 'button', class: 'btn', click: ui.hideModal }, _('Close')),
					' ',
					E('button', {
						type: 'button',
						class: 'btn cbi-button cbi-button-apply',
						click() {
							pw.reassignGroup(ids, grp.getValue()).then(() => window.location.reload());
						}
					}, _('Save'))
				])
			]);
		};

		const openSetNodeModal = (node) => {
			const buttons = shuntRuleList.length > 0
				? shuntRuleList.map(r => E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-edit',
					click() {
						if (!confirm(_('Are you sure set this node?'))) return;
						pw.setNode(globalNodeId, r['.name'], node['.name']).then(() => {
							ui.hideModal();
							window.location.href = pw.url('log');
						});
					}
				}, r.remarks))
				: [ E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-edit',
					click() {
						if (!confirm(_('Are you sure set this node?'))) return;
						pw.setNode('@global[0]', 'node', node['.name']).then(() => {
							ui.hideModal();
							window.location.href = pw.url('log');
						});
					}
				}, _('Node')) ];

			ui.showModal(_('You choose node is:') + ' ' + (node.remarks || node['.name']), [
				E('div', { class: 'pw-set-node-section' }, [
					E('div', { class: 'pw-set-node-buttons' }, buttons)
				]),
				E('div', { class: 'right' }, [
					E('button', { type: 'button', class: 'btn', click: ui.hideModal }, _('Close'))
				])
			]);
		};

		const toolbar = E('div', { class: 'pw-toolbar' }, [
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-add',
				click() {
					pw.addNode(activeGroup, true).then(res => {
						if (res && res.result) window.location.href = pw.url('node_config', { id: res.result });
					});
				}
			}, _('Add')),
			E('button', { type: 'button', class: 'btn cbi-button cbi-button-add', click: openAddLinkModal }, _('Add the node via the link')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-remove',
				click() {
					if (!confirm(_('Are you sure to clear all nodes?'))) return;
					pw.clearAllNodes().then(() => window.location.reload());
				}
			}, _('Clear all nodes')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-remove',
				click() {
					const ids = getSelectedIds();
					if (!ids.length) { alert(_('You no select nodes !')); return; }
					if (!confirm(_('Are you sure to delete select nodes?'))) return;
					pingCancelled = true;
					ui.showModal(_('Processing, please wait…'), [ E('p', { class: 'spinning' }, _('Deleting...')) ]);
					pw.deleteSelectNodes(ids, true).then(() => window.location.reload());
				}
			}, _('Delete select nodes')),
			E('button', { type: 'button', class: 'btn cbi-button cbi-button-edit', click: openReassignModal }, _('Reassign Group')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click: async () => {
					const groups = Object.keys(pendingOrders);
					if (groups.length) {
						const fullOrder = [];
						groups.forEach(g => fullOrder.push(...pendingOrders[g]));
						await pw.reorderSections('passwall2', fullOrder);
						pendingOrders = {};
					}
					await m.save();
					await uci.apply();
					pw.notify(_('Saved and applied'));
				}
			}, _('Save & Apply'))
		]);

		const testPing = (node, linkEl, type) => {
			if (linkEl.dataset.busy === '1') return;
			const addr = (node.address || '').trim();
			const port = String(node.port || '').trim();
			if (!addr || /[\u4E00-\u9FFF]+/.test(addr)) return;
			if (type === 'tcping' && !port) return;
			linkEl.dataset.busy = '1';
			linkEl.style.color = '';
			linkEl.textContent = _('Check...');
			pw.pingNode(0, addr, port, type).then(res => {
				const raw = res && res.ping ? String(res.ping).trim() : '';
				if (!raw) {
					linkEl.textContent = _('Timeout');
					linkEl.style.color = '#fb6340';
				} else {
					const ms = parseInt(raw, 10);
					linkEl.textContent = raw + ' ms';
					linkEl.style.color = ms < 100 ? '#2dce89' : (ms < 200 ? '#fb9a05' : '#fb6340');
				}
			}).catch(() => {
				linkEl.textContent = _('Error');
				linkEl.style.color = '#fb6340';
			}).finally(() => { linkEl.dataset.busy = '0'; });
		};

		const testUrl = (node, linkEl) => {
			if (linkEl.dataset.busy === '1') return;
			linkEl.dataset.busy = '1';
			linkEl.style.color = '';
			linkEl.textContent = _('Check...');
			pw.urltestNode(0, node['.name']).then(res => {
				const raw = res && res.use_time ? String(res.use_time).trim() : '';
				if (!raw) {
					linkEl.textContent = _('Timeout');
					linkEl.style.color = '#fb6340';
				} else {
					const ms = parseInt(raw, 10);
					linkEl.textContent = ms + ' ms';
					linkEl.style.color = ms < 1000 ? '#2dce89' : (ms < 2000 ? '#fb9a05' : '#fb6340');
				}
			}).catch(() => {
				linkEl.textContent = _('Error');
				linkEl.style.color = '#fb6340';
			}).finally(() => { linkEl.dataset.busy = '0'; });
		};

		const runAutoPing = (entries, ptype) => {
			if (ptype !== 'icmp' && ptype !== 'tcping') return;
			const now = Date.now();
			const tasks = [];
			const byKey = {};

			entries.forEach(({ node, el }) => {
				const addr = (node.address || '').trim();
				const port = String(node.port || '').trim();
				if (!addr || /[\u4E00-\u9FFF]+/.test(addr)) return;
				if (ptype === 'tcping' && !port) return;
				const cacheKey = ptype + ':' + addr + ':' + port;
				try {
					const cached = JSON.parse(localStorage.getItem(cacheKey));
					if (cached && cached.savetime && (now - cached.timestamp) < cached.savetime) {
						if (cached.value >= 0) {
							el.textContent = cached.value + ' ms';
							el.style.color = cached.value < 100 ? '#2dce89' : (cached.value < 200 ? '#fb9a05' : '#fb6340');
						} else {
							el.textContent = _('Timeout');
							el.style.color = '#fb6340';
						}
						return;
					}
				} catch (e) {}
				if (!byKey[cacheKey]) {
					byKey[cacheKey] = { key: cacheKey, addr, port, els: [] };
					tasks.push(byKey[cacheKey]);
				}
				byKey[cacheKey].els.push(el);
			});

			let idx = 0;
			const worker = () => {
				if (pingCancelled || idx >= tasks.length) return;
				const t = tasks[idx++];
				pw.pingNode(0, t.addr, t.port, ptype).then(res => {
					const raw = res && res.ping ? String(res.ping).trim() : '';
					if (raw) {
						const ms = parseInt(raw, 10);
						try {
							localStorage.setItem(t.key, JSON.stringify({ timestamp: Date.now(), savetime: 150000, value: ms }));
						} catch (e) {}
						t.els.forEach(el => {
							el.textContent = raw + ' ms';
							el.style.color = ms < 100 ? '#2dce89' : (ms < 200 ? '#fb9a05' : '#fb6340');
						});
					} else {
						try {
							localStorage.setItem(t.key, JSON.stringify({ timestamp: Date.now(), savetime: 60000, value: -1 }));
						} catch (e) {}
						t.els.forEach(el => {
							el.textContent = _('Timeout');
							el.style.color = '#fb6340';
						});
					}
				}).catch(() => {
					t.els.forEach(el => {
						el.textContent = _('Timeout');
						el.style.color = '#fb6340';
					});
				}).finally(worker);
			};

			for (let w = 0; w < 20; w++) worker();
		};

		const rebuildList = () => {
			pingCancelled = true;
			setTimeout(() => { pingCancelled = false; }, 0);
			listContainer.innerHTML = '';

			const grouped = {};
			currentNodes.forEach(n => {
				const g = (n.group && n.group !== '') ? n.group : 'default';
				if (!grouped[g]) grouped[g] = [];
				grouped[g].push(n);
			});
			const gNames = Object.keys(grouped);
			if (!gNames.length) {
				listContainer.appendChild(E('div', { class: 'cbi-section' }, [
					E('p', { class: 'pw-muted' }, _('No nodes yet. Click Add or add via link.'))
				]));
				return;
			}
			if (!grouped[activeGroup]) activeGroup = gNames[0];

			const tabsEl = E('ul', { class: 'pw-tabs' });
			gNames.forEach(g => {
				tabsEl.appendChild(E('li', {
					class: 'pw-tab' + (g === activeGroup ? ' active' : ''),
					click() { activeGroup = g; rebuildList(); }
				}, [
					g === 'default' ? _('default') : g,
					E('span', { class: 'pw-tab-count' }, '| ' + grouped[g].length)
				]));
			});
			listContainer.appendChild(tabsEl);

			const groupNodes = grouped[activeGroup];
			const originalOrder = groupNodes.map(n => n['.name']);
			const typeSet = Array.from(new Set(groupNodes.map(getTypeKey))).sort();

			const filterType = E('select', { class: 'cbi-input-select' },
				[ E('option', { value: '' }, _('All')) ].concat(typeSet.map(t => E('option', { value: t }, t || _('(empty)'))))
			);
			const filterSearch = E('input', { type: 'search', class: 'cbi-input-text', placeholder: _('search...') });
			const countLabel = E('span', { class: 'pw-muted', style: 'font-size:0.85em;' });

			const tbody = E('tbody');
			const selectAllCb = E('input', { type: 'checkbox' });
			const autoPingEntries = [];
			const rowMap = {};

			const syncOrder = () => {
				const ids = Array.from(tbody.querySelectorAll('tr[data-sid]')).map(tr => tr.getAttribute('data-sid'));
				pendingOrders[activeGroup] = ids;
			};

			const applyFilter = () => {
				const qt = filterType.value;
				const qs = filterSearch.value.trim().toLowerCase();
				let shown = 0;
				const rows = tbody.querySelectorAll('tr[data-sid]');
				rows.forEach(tr => {
					const n = rowMap[tr.getAttribute('data-sid')];
					let ok = true;
					if (qt && getTypeKey(n) !== qt) ok = false;
					if (qs && !((n.remarks || '').toLowerCase().includes(qs) || (n.address || '').toLowerCase().includes(qs))) ok = false;
					tr.classList.toggle('pw-row-hidden', !ok);
					if (ok) shown++;
				});
				countLabel.textContent = _('Shown %s of %t').replace('%s', shown).replace('%t', rows.length);
				selectAllCb.checked = false;
			};

			selectAllCb.addEventListener('change', () => {
				tbody.querySelectorAll('tr[data-sid]').forEach(tr => {
					if (tr.classList.contains('pw-row-hidden')) return;
					const cb = tr.querySelector('input.pw-node-select');
					if (cb) cb.checked = selectAllCb.checked;
				});
			});

			let sortState = { key: null, dir: 1 };
			const sortRows = (key) => {
				const rows = Array.from(tbody.querySelectorAll('tr[data-sid]'));
				if (key === 'orig') {
					sortState = { key: null, dir: 1 };
					const idxMap = {};
					originalOrder.forEach((id, i) => { idxMap[id] = i; });
					rows.sort((a, b) => (idxMap[a.getAttribute('data-sid')] || 0) - (idxMap[b.getAttribute('data-sid')] || 0));
				} else {
					if (sortState.key === key) sortState.dir *= -1;
					else sortState = { key, dir: 1 };
					const d = sortState.dir;
					rows.sort((a, b) => {
						const na = rowMap[a.getAttribute('data-sid')];
						const nb = rowMap[b.getAttribute('data-sid')];
						if (key === 'name') return d * String(na.remarks || '').localeCompare(String(nb.remarks || ''), undefined, { numeric: true });
						if (key === 'type') return d * (getTypeKey(na).localeCompare(getTypeKey(nb)) || String(na.remarks || '').localeCompare(String(nb.remarks || '')));
						if (key === 'addr') return d * String((na.address || '') + ':' + (na.port || '')).localeCompare(String((nb.address || '') + ':' + (nb.port || '')), undefined, { numeric: true });
						if (key === 'ping' || key === 'tcping' || key === 'urltest') {
							const sel = key === 'ping' ? '.pw-cell-ping' : (key === 'tcping' ? '.pw-cell-tcping' : '.pw-cell-url');
							const va = parseLatency(a.querySelector(sel)?.textContent);
							const vb = parseLatency(b.querySelector(sel)?.textContent);
							if (va === null && vb === null) return 0;
							if (va === null) return 1;
							if (vb === null) return -1;
							return d * (va - vb);
						}
						return 0;
					});
				}
				rows.forEach(r => tbody.appendChild(r));
				syncOrder();
			};

			groupNodes.forEach(n => {
				const id = n['.name'];
				rowMap[id] = n;
				const isUsing = (id === nowUseId);
				const remarksChildren = [ E('span', { style: isUsing ? 'color:#fb6340;font-weight:600;' : '' }, formatNodeRemarks(n)) ];
				if (showInfo === '1') {
					const portStr = String(n.port || n.hysteria_hop || n.hysteria2_hop || '').replace(/:/g, '-');
					const addrStr = n.full_address || n.address || '';
					if (addrStr && portStr) {
						remarksChildren.push(E('br'), E('span', { class: 'pw-muted', style: 'font-size:0.85em;' }, addrStr + ':' + portStr));
					}
				}

				const pingLink = E('a', {
					href: '#',
					click(ev) { ev.preventDefault(); testPing(n, pingLink, 'icmp'); }
				}, autoDetect === 'icmp' ? '---' : (n.address ? _('Test') : '---'));
				if (autoDetect === 'icmp' && n.address) autoPingEntries.push({ node: n, el: pingLink });

				const tcpingLink = E('a', {
					href: '#',
					click(ev) { ev.preventDefault(); testPing(n, tcpingLink, 'tcping'); }
				}, autoDetect === 'tcping' ? '---' : (n.address && n.port ? _('Test') : '---'));
				if (autoDetect === 'tcping' && n.address && n.port) autoPingEntries.push({ node: n, el: tcpingLink });

				const canUrlTest = (n.address && n.port) || (n.type === 'Xray' && n.protocol === '_custom');
				const urlLink = canUrlTest
					? E('a', { href: '#', click(ev) { ev.preventDefault(); testUrl(n, urlLink); } }, _('Test'))
					: E('span', { class: 'pw-muted' }, '---');

				const tr = E('tr', {
					class: 'tr' + (isUsing ? ' pw-now-use' : ''),
					'data-sid': id,
					title: isUsing ? _('Using...') : ''
				}, [
					E('td', { class: 'td' }, [ E('input', { type: 'checkbox', class: 'pw-node-select', 'data-id': id }) ]),
					E('td', { class: 'td', style: 'text-align:left;' }, remarksChildren),
					E('td', { class: 'td pw-cell-ping' }, [ pingLink ]),
					E('td', { class: 'td pw-cell-tcping' }, [ tcpingLink ]),
					E('td', { class: 'td pw-cell-url' }, [ urlLink ]),
					E('td', { class: 'td pw-full-row' }, [
						E('div', { class: 'pw-actions-cell' }, [
							E('button', {
								type: 'button',
								class: 'btn cbi-button',
								click() {
									const first = tbody.querySelector('tr[data-sid]');
									if (first && first !== tr) { tbody.insertBefore(tr, first); syncOrder(); }
								}
							}, _('To Top')),
							E('button', {
								type: 'button',
								class: 'btn cbi-button cbi-button-apply',
								click() { openSetNodeModal(n); }
							}, _('Use')),
							E('button', {
								type: 'button',
								class: 'btn cbi-button cbi-button-add',
								click() {
									pw.copyNode(id).then(res => {
										if (res && res.result) window.location.href = pw.url('node_config', { id: res.result });
									});
								}
							}, _('Copy')),
							E('button', {
								type: 'button',
								class: 'btn cbi-button cbi-button-edit',
								click() { window.location.href = pw.url('node_config', { id }); }
							}, _('Edit')),
							E('button', {
								type: 'button',
								class: 'btn cbi-button cbi-button-remove',
								click() {
									if (!confirm(_('Delete') + ': ' + (n.remarks || id) + ' ?')) return;
									pw.deleteSelectNodes([ id ], true).then(() => window.location.reload());
								}
							}, _('Delete')),
							E('span', { class: 'pw-drag-handle', title: _('Drag to reorder') }, '⠿')
						])
					])
				]);
				tbody.appendChild(tr);
			});

			filterType.addEventListener('change', applyFilter);
			filterSearch.addEventListener('input', applyFilter);

			const filterBar = E('div', { class: 'pw-filter-bar' }, [
				E('label', {}, _('Type') + ': '),
				filterType,
				filterSearch,
				E('button', {
					type: 'button',
					class: 'btn cbi-button',
					click() { filterType.value = ''; filterSearch.value = ''; applyFilter(); }
				}, _('Reset')),
				E('button', { type: 'button', class: 'btn cbi-button', click: () => sortRows('type') }, _('Type')),
				E('button', { type: 'button', class: 'btn cbi-button', click: () => sortRows('addr') }, _('Address')),
				E('button', { type: 'button', class: 'btn cbi-button', click: () => sortRows('orig') }, '↺'),
				countLabel
			]);

			const table = E('table', { class: 'table pw-table-responsive' }, [
				E('thead', {}, [
					E('tr', { class: 'tr cbi-section-table-titles' }, [
						E('th', { class: 'th', style: 'width:32px;' }, [ selectAllCb ]),
						E('th', { class: 'th pw-sort-btn', style: 'text-align:left;', click: () => sortRows('name') }, _('Remarks')),
						E('th', { class: 'th pw-sort-btn', style: 'width:80px;', click: () => sortRows('ping') }, 'Ping'),
						E('th', { class: 'th pw-sort-btn', style: 'width:80px;', click: () => sortRows('tcping') }, 'TCPing'),
						E('th', { class: 'th pw-sort-btn', style: 'width:85px;', click: () => sortRows('urltest') }, _('URL Test')),
						E('th', { class: 'th', style: 'text-align:right;' }, _('Actions'))
					])
				]),
				tbody
			]);

			listContainer.appendChild(E('div', { class: 'cbi-section', style: 'margin-top:0;' }, [ filterBar, table ]));
			applyFilter();
			widgets.initSortableTable(table, { onOrderChange: syncOrder });
			cleanPingCache();
			if (autoPingEntries.length) runAutoPing(autoPingEntries, autoDetect);
		};

		return m.render().then(mapEl => {
			rebuildList();
			return E('div', {}, [ mapEl, toolbar, listContainer ]);
		});
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
