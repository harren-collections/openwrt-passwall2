'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.rpc as pw';

let openPanel = null;

function closeOpenPanel() {
	if (openPanel) {
		openPanel.remove();
		openPanel = null;
	}
}

document.addEventListener('click', (e) => {
	if (openPanel && !openPanel.contains(e.target) && !e.target.closest('.pw-node-dd-btn') && !e.target.closest('.pw-combo-toggle')) {
		closeOpenPanel();
	}
});

document.addEventListener('keydown', (e) => {
	if (e.key === 'Escape') closeOpenPanel();
});

function positionPanel(panel, anchor) {
	const rect = anchor.getBoundingClientRect();
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	panel.style.left = Math.max(8, Math.min(rect.left, vw - Math.max(260, rect.width) - 8)) + 'px';
	panel.style.minWidth = Math.max(240, Math.min(rect.width, vw - 16)) + 'px';
	const spaceBelow = vh - rect.bottom - 12;
	if (spaceBelow >= 200 || spaceBelow >= rect.top) {
		panel.style.top = (rect.bottom + 4) + 'px';
		panel.style.maxHeight = Math.max(160, Math.min(380, spaceBelow)) + 'px';
	} else {
		panel.style.bottom = (vh - rect.top + 4) + 'px';
		panel.style.maxHeight = Math.max(160, Math.min(380, rect.top - 12)) + 'px';
	}
}

function showGroupedPanel(anchor, items, selectedVal, onSelect) {
	if (openPanel && openPanel._anchor === anchor) {
		closeOpenPanel();
		return;
	}
	closeOpenPanel();
	const list = E('div', { class: 'pw-node-dd-list' });
	const searchInput = E('input', {
		type: 'text',
		class: 'cbi-input-text',
		placeholder: _('Search...')
	});
	const panel = E('div', { class: 'pw-node-dd-panel' }, [
		E('div', { class: 'pw-node-dd-search' }, [ searchInput ]),
		list
	]);

	const collapsed = {};

	function renderList(filter) {
		list.innerHTML = '';
		const q = (filter || '').trim().toLowerCase();
		const staticItems = [];
		const groups = {};
		const groupOrder = [];

		items.forEach(it => {
			if (q && !String(it.label).toLowerCase().includes(q) && !String(it.value).toLowerCase().includes(q) && !String(it.group || '').toLowerCase().includes(q))
				return;
			if (!it.group) {
				staticItems.push(it);
			} else {
				if (!groups[it.group]) {
					groups[it.group] = [];
					groupOrder.push(it.group);
				}
				groups[it.group].push(it);
			}
		});

		staticItems.forEach(it => {
			const row = E('div', {
				class: 'pw-node-dd-item' + (it.value === selectedVal ? ' selected' : ''),
				title: it.label
			}, it.label);
			row.addEventListener('click', () => {
				closeOpenPanel();
				onSelect(it.value, it.label);
			});
			list.appendChild(row);
		});

		groupOrder.forEach(g => {
			const isCollapsed = !q && collapsed[g];
			const arrow = E('span', {}, isCollapsed ? '▸' : '▾');
			const hdr = E('div', { class: 'pw-node-dd-group-hdr' }, [
				E('span', {}, g + ' (' + groups[g].length + ')'),
				arrow
			]);
			const body = E('div', { style: isCollapsed ? 'display:none' : '' });
			groups[g].forEach(it => {
				const row = E('div', {
					class: 'pw-node-dd-item' + (it.value === selectedVal ? ' selected' : ''),
					title: it.label
				}, it.label);
				row.addEventListener('click', () => {
					closeOpenPanel();
					onSelect(it.value, it.label);
				});
				body.appendChild(row);
			});
			hdr.addEventListener('click', (e) => {
				e.stopPropagation();
				collapsed[g] = !collapsed[g];
				body.style.display = collapsed[g] ? 'none' : '';
				arrow.textContent = collapsed[g] ? '▸' : '▾';
			});
			list.appendChild(hdr);
			list.appendChild(body);
		});

		if (!staticItems.length && !groupOrder.length) {
			list.appendChild(E('div', { class: 'pw-node-dd-item pw-muted' }, _('No results')));
		}
	}

	searchInput.addEventListener('input', () => renderList(searchInput.value));
	renderList('');
	document.body.appendChild(panel);
	positionPanel(panel, anchor);
	panel._anchor = anchor;
	openPanel = panel;
	setTimeout(() => searchInput.focus(), 0);
}

function createGroupedDropdown(opts) {
	const items = opts.items || [];
	let current = opts.value != null ? String(opts.value) : '';
	const findLabel = (val) => {
		const hit = items.find(i => i.value === val);
		return hit ? hit.label : (val || (opts.placeholder || _('Please select')));
	};

	const labelSpan = E('span', { class: 'pw-node-dd-label' }, findLabel(current));
	const hidden = E('input', {
		type: 'hidden',
		id: opts.id || '',
		name: opts.name || '',
		value: current
	});
	const btn = E('button', {
		type: 'button',
		class: 'pw-node-dd-btn',
		title: findLabel(current)
	}, [
		labelSpan,
		E('span', { class: 'pw-node-dd-caret' }, '▾')
	]);

	const setValue = (val, fire) => {
		current = val != null ? String(val) : '';
		hidden.value = current;
		const lbl = findLabel(current);
		labelSpan.textContent = lbl;
		btn.title = lbl;
		if (opts.onChange) opts.onChange(current, lbl);
		if (fire) {
			hidden.dispatchEvent(new Event('change', { bubbles: true }));
			hidden.dispatchEvent(new CustomEvent('widget-change', { bubbles: true }));
		}
	};

	btn.addEventListener('click', (e) => {
		e.stopPropagation();
		showGroupedPanel(btn, items, current, (val) => {
			setValue(val, true);
		});
	});

	const container = E('div', { class: 'pw-node-control' }, [
		E('div', { class: 'pw-node-dd' }, [ hidden, btn ])
	]);

	if (opts.extraButtons) {
		const actions = E('div', { class: 'pw-node-actions' });
		opts.extraButtons(actions, () => current);
		container.appendChild(actions);
	}

	return {
		node: container,
		input: hidden,
		getValue: () => current,
		setValue
	};
}

function notifyWidgetChange(el, opt) {
	if (el) {
		el.dispatchEvent(new Event('change', { bubbles: true }));
		el.dispatchEvent(new CustomEvent('widget-change', { bubbles: true }));
	}
	if (opt && opt.map && typeof opt.map.checkDepends === 'function') {
		opt.map.checkDepends();
	}
}

const PWNodeListValue = form.Value.extend({
	__name__: 'PW.NodeListValue',

	__init__() {
		this.super('__init__', arguments);
		this.nodeItems = [];
		this.showEdit = false;
		this.showLog = null;
		this._inputs = {};
	},

	setItems(items) {
		this.nodeItems = items || [];
		return this;
	},

	renderWidget(section_id, option_index, cfgvalue) {
		const self = this;
		const value = (cfgvalue != null) ? String(cfgvalue) : (this.default != null ? String(this.default) : '');
		const dd = createGroupedDropdown({
			id: this.cbid(section_id),
			name: this.cbid(section_id),
			value,
			items: this.nodeItems,
			onChange(val) {
				if (self.map && typeof self.map.checkDepends === 'function')
					self.map.checkDepends();
				if (self.onNodeChange) self.onNodeChange(val, section_id);
			},
			extraButtons(actions, getVal) {
				if (self.showEdit) {
					const editLink = E('a', {
						href: '#',
						click(ev) {
							ev.preventDefault();
							const v = getVal();
							if (!v || v.startsWith('_')) return;
							if (v.startsWith('socks_'))
								window.location.href = pw.url('socks_config', { id: v });
							else
								window.location.href = pw.url('node_config', { id: v });
						}
					}, _('Edit'));
					actions.appendChild(editLink);
				}
				if (self.showLog) {
					const logLink = E('a', {
						href: '#',
						click(ev) {
							ev.preventDefault();
							const info = (typeof self.showLog === 'function') ? self.showLog(section_id) : self.showLog;
							if (info && info.type && info.id) pw.openLogViewer(info.type, info.id);
						}
					}, _('Log'));
					actions.appendChild(logLink);
				}
			}
		});
		this._inputs[section_id] = dd.input;
		return dd.node;
	},

	formvalue(section_id) {
		const el = (this._inputs && this._inputs[section_id]) || document.getElementById(this.cbid(section_id));
		return el ? el.value : null;
	}
});

const PWNodeValue = form.Value.extend({
	__name__: 'PW.NodeValue',

	__init__() {
		this.super('__init__', arguments);
		this.nodeItems = [];
		this._inputs = {};
	},

	setItems(items) {
		this.nodeItems = items || [];
		return this;
	},

	renderWidget(section_id, option_index, cfgvalue) {
		const self = this;
		const value = (cfgvalue != null) ? String(cfgvalue) : (this.default != null ? String(this.default) : '');
		const hit = this.nodeItems.find(i => i.value === value);
		const textInput = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			id: this.cbid(section_id),
			name: this.cbid(section_id),
			value,
			placeholder: this.placeholder || '',
			style: 'flex:1 1 auto;min-width:140px;',
			title: hit ? hit.label : value
		});
		textInput.addEventListener('input', () => {
			textInput.dispatchEvent(new CustomEvent('widget-change', { bubbles: true }));
			if (self.map && typeof self.map.checkDepends === 'function') self.map.checkDepends();
		});
		const toggleBtn = E('button', {
			type: 'button',
			class: 'btn cbi-button pw-combo-toggle',
			title: _('Select Node'),
			click(e) {
				e.stopPropagation();
				showGroupedPanel(textInput, this.nodeItems || [], textInput.value, (val, lbl) => {
					textInput.value = val;
					textInput.title = lbl;
					notifyWidgetChange(textInput, self);
				});
			}
		}, '▾');
		toggleBtn.nodeItems = this.nodeItems;
		this._inputs[section_id] = textInput;
		return E('div', { class: 'pw-node-control' }, [ textInput, toggleBtn ]);
	},

	formvalue(section_id) {
		const el = (this._inputs && this._inputs[section_id]) || document.getElementById(this.cbid(section_id));
		return el ? el.value.trim() : null;
	}
});

const PWNodeDynamicList = form.Value.extend({
	__name__: 'PW.NodeDynamicList',

	__init__() {
		this.super('__init__', arguments);
		this.nodeItems = [];
		this._inputs = {};
	},

	setItems(items) {
		this.nodeItems = items || [];
		return this;
	},

	renderWidget(section_id, option_index, cfgvalue) {
		const self = this;
		let values = [];
		if (Array.isArray(cfgvalue)) values = cfgvalue.slice();
		else if (cfgvalue) values = [ String(cfgvalue) ];

		const wrapper = E('div', {
			class: 'pw-dyn-list',
			id: this.cbid(section_id)
		});

		const addPicker = createGroupedDropdown({
			items: this.nodeItems,
			value: '',
			placeholder: _('-- Add Node --')
		});

		function renderRows() {
			wrapper.innerHTML = '';
			values.forEach((v, idx) => {
				const hit = self.nodeItems.find(i => i.value === v);
				const label = hit ? hit.label : v;
				const row = E('div', { class: 'pw-dyn-row' }, [
					E('input', { type: 'hidden', 'data-pw-dyn': '1', value: v }),
					E('span', { class: 'cbi-input-text', style: 'flex:1 1 auto;padding:4px 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }, label),
					E('button', {
						type: 'button',
						class: 'btn cbi-button cbi-button-remove',
						click() {
							values.splice(idx, 1);
							renderRows();
							notifyWidgetChange(wrapper, self);
						}
					}, '×')
				]);
				wrapper.appendChild(row);
			});
			const addRow = E('div', { class: 'pw-dyn-row' }, [
				addPicker.node,
				E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-add',
					click() {
						const val = addPicker.getValue();
						if (!val || values.includes(val)) return;
						values.push(val);
						addPicker.setValue('', false);
						renderRows();
						notifyWidgetChange(wrapper, self);
					}
				}, '+')
			]);
			wrapper.appendChild(addRow);
		}

		renderRows();
		this._inputs[section_id] = wrapper;
		return wrapper;
	},

	formvalue(section_id) {
		const el = (this._inputs && this._inputs[section_id]) || document.getElementById(this.cbid(section_id));
		if (!el) return [];
		const inputs = el.querySelectorAll('input[data-pw-dyn="1"]');
		const out = [];
		inputs.forEach(i => {
			if (i.value && !out.includes(i.value)) out.push(i.value);
		});
		return out;
	}
});

const PWNodeMultiValue = form.Value.extend({
	__name__: 'PW.NodeMultiValue',

	__init__() {
		this.super('__init__', arguments);
		this.nodeItems = [];
		this.cast = 'table';
		this._inputs = {};
	},

	setItems(items) {
		this.nodeItems = items || [];
		return this;
	},

	renderWidget(section_id, option_index, cfgvalue) {
		const self = this;
		let selected = new Set();
		if (Array.isArray(cfgvalue)) cfgvalue.forEach(v => selected.add(String(v)));
		else if (typeof cfgvalue === 'string' && cfgvalue.trim()) {
			cfgvalue.trim().split(/\s+/).forEach(v => selected.add(v));
		}

		const wrapper = E('div', {
			id: this.cbid(section_id),
			class: 'pw-multi-node-wrap'
		});
		const search = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			placeholder: _('Search...')
		});
		const countSpan = E('span', { class: 'pw-muted', style: 'font-size:0.85em;' });
		const box = E('div', { class: 'pw-multi-node-box' });

		function updateCount() {
			countSpan.textContent = _('Selected') + ': ' + selected.size;
		}

		function render() {
			box.innerHTML = '';
			const q = search.value.trim().toLowerCase();
			const groups = {};
			const order = [];
			self.nodeItems.forEach(it => {
				if (q && !String(it.label).toLowerCase().includes(q) && !String(it.group || '').toLowerCase().includes(q))
					return;
				const g = it.group || _('default');
				if (!groups[g]) { groups[g] = []; order.push(g); }
				groups[g].push(it);
			});
			order.forEach(g => {
				const hdr = E('div', { class: 'pw-node-dd-group-hdr' }, [
					E('span', {}, g + ' (' + groups[g].length + ')'),
					E('span', { class: 'pw-node-actions' }, [
						E('a', {
							href: '#',
							click(e) {
								e.preventDefault();
								groups[g].forEach(it => selected.add(it.value));
								render();
								notifyWidgetChange(wrapper, self);
							}
						}, _('All')),
						E('a', {
							href: '#',
							click(e) {
								e.preventDefault();
								groups[g].forEach(it => selected.delete(it.value));
								render();
								notifyWidgetChange(wrapper, self);
							}
						}, _('None'))
					])
				]);
				box.appendChild(hdr);
				groups[g].forEach(it => {
					const cb = E('input', {
						type: 'checkbox',
						checked: selected.has(it.value) ? '' : null,
						change() {
							if (cb.checked) selected.add(it.value);
							else selected.delete(it.value);
							updateCount();
							notifyWidgetChange(wrapper, self);
						}
					});
					box.appendChild(E('label', { class: 'pw-multi-node-item' }, [ cb, E('span', {}, it.label) ]));
				});
			});
			updateCount();
		}

		search.addEventListener('input', render);
		wrapper.appendChild(E('div', { class: 'pw-multi-node-toolbar' }, [
			search,
			E('button', {
				type: 'button',
				class: 'btn cbi-button',
				click() {
					self.nodeItems.forEach(it => selected.add(it.value));
					render();
					notifyWidgetChange(wrapper, self);
				}
			}, _('Select all')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button',
				click() {
					selected.clear();
					render();
					notifyWidgetChange(wrapper, self);
				}
			}, _('Clear')),
			countSpan
		]));
		wrapper.appendChild(box);
		wrapper._getSelected = () => Array.from(selected);
		render();
		this._inputs[section_id] = wrapper;
		return wrapper;
	},

	formvalue(section_id) {
		const el = (this._inputs && this._inputs[section_id]) || document.getElementById(this.cbid(section_id));
		if (!el || !el._getSelected) return this.cast === 'string' ? '' : [];
		const vals = el._getSelected();
		return this.cast === 'string' ? vals.join(' ') : vals;
	}
});

const PWTextValue = form.TextValue.extend({
	renderWidget(section_id, option_index, cfgvalue) {
		const el = this.super('renderWidget', [ section_id, option_index, cfgvalue ]);
		const ta = el.querySelector ? (el.tagName === 'TEXTAREA' ? el : el.querySelector('textarea')) : el;
		if (ta) {
			ta.classList.add('pw-mono');
			if (this.wrap) ta.setAttribute('wrap', this.wrap);
			if (this.rows) ta.setAttribute('rows', this.rows);
		}
		return el;
	}
});

function initSortableTable(tableEl, opts) {
	opts = opts || {};
	if (!tableEl) return Promise.resolve(null);
	return pw.loadScript(L.resource('passwall2/Sortable.min.js')).then(() => {
		if (!window.Sortable) return null;
		const root = tableEl.querySelector('tbody') || tableEl;
		if (root._pwSortable) return root._pwSortable;
		root._pwSortable = window.Sortable.create(root, {
			handle: opts.handle || '.pw-drag-handle',
			draggable: opts.rowSelector || 'tr[data-sid]',
			animation: 150,
			ghostClass: 'pw-dragging-row',
			fallbackOnBody: true,
			swapThreshold: 0.65,
			onEnd() {
				if (opts.onOrderChange) {
					const ids = Array.from(root.querySelectorAll(opts.rowSelector || 'tr[data-sid]'))
						.map(tr => tr.getAttribute('data-sid'))
						.filter(Boolean);
					opts.onOrderChange(ids);
				}
			}
		});
		return root._pwSortable;
	}).catch(err => {
		console.error('Sortable init failed:', err);
		return null;
	});
}

function buildShuntOptions(opts) {
	const { s, tab, nodeId, env, nodesList, normalIds, onGroupChange } = opts;
	const nodeType = uci.get('passwall2', nodeId, 'type') || '';
	const addOpt = (cls, name, title, desc) => {
		const o = tab ? s.taboption(tab, cls, name, title, desc) : s.option(cls, name, title, desc);
		o.cfgvalue = () => uci.get('passwall2', nodeId, name);
		o.write = (sid, val) => uci.set('passwall2', nodeId, name, val);
		o.remove = () => uci.unset('passwall2', nodeId, name);
		return o;
	};

	if (nodeType === 'Xray') {
		const ds = addOpt(form.ListValue, 'domainStrategy', _('Domain Strategy'),
			"<ul><li>" + _("'AsIs': Only use domain for routing. Default value.")
			+ "</li><li>" + _("'IPIfNonMatch': When no rule matches current domain, resolves it into IP addresses (A or AAAA records) and try all rules again.")
			+ "</li><li>" + _("'IPOnDemand': As long as there is a IP-based rule, resolves the domain into IP immediately.")
			+ "</li></ul>");
		ds.value('AsIs');
		ds.value('IPIfNonMatch');
		ds.value('IPOnDemand');
		ds.default = 'IPOnDemand';

		const dm = addOpt(form.ListValue, 'domainMatcher', _('Domain matcher'));
		dm.value('hybrid');
		dm.value('linear');
	}

	addOpt(form.Flag, 'fakedns', 'FakeDNS ' + _('Main switch'),
		_('Use FakeDNS work in the domain that proxy.') + '<br>' +
		_('Suitable scenarios for let the node servers get the target domain names.') + '<br>' +
		_('Such as: DNS unlocking of streaming media, reducing DNS query latency, etc.'));

	const wi = addOpt(form.Flag, 'write_ipset_direct', _('Direct DNS result write to IPSet'),
		_('Perform the matching direct domain name rules into IP to IPSet/NFTSet, and then connect directly (not entering the core).') + ' ' +
		_('Maybe conflict with some special circumstances.'));
	wi.default = '1';
	wi.rmempty = false;

	if (env.has_geoview) {
		const eg = addOpt(form.Flag, 'enable_geoview_ip', _('Enable GeoIP Data Parsing'),
			'<ul><li>' + _('Analyzes and preloads GeoIP data to enhance the shunt performance.') + '</li>' +
			'<li>' + _('Note: Increases resource usage.') + ' ' + _('Maybe conflict with some special circumstances.') + '</li></ul>');
		eg.default = '1';
		eg.rmempty = false;
		eg.write = (sid, val) => {
			const old = uci.get('passwall2', nodeId, 'enable_geoview_ip') || '0';
			uci.set('passwall2', nodeId, 'enable_geoview_ip', val);
			if ((val || '0') !== old) uci.set('passwall2', '@global[0]', 'flush_set', '1');
		};
	}

	const groupSet = new Set();
	uci.sections('passwall2', 'shunt_rules').forEach(r => {
		if (r.group && r.group !== '') groupSet.add(r.group);
	});
	const activeGroup = (opts.shuntGroup !== undefined && opts.shuntGroup !== null)
		? opts.shuntGroup
		: (uci.get('passwall2', nodeId, 'shunt_group') || '');

	const sg = addOpt(form.ListValue, 'shunt_group', _('Shunt Rule Group'));
	sg.value('', _('default'));
	Array.from(groupSet).forEach(g => sg.value(g));
	sg.cfgvalue = () => activeGroup;
	if (opts.shuntGroup !== undefined && opts.shuntGroup !== null) sg.forcewrite = true;
	sg.onchange = function(ev, sid, val) {
		if (onGroupChange) onGroupChange(val);
	};

	const targetGroupLower = String(activeGroup).toLowerCase();
	const shuntRules = uci.sections('passwall2', 'shunt_rules')
		.filter(e => String(e.group || '').toLowerCase() === targetGroupLower)
		.map(e => ({
			id: e['.name'],
			remarks: e.remarks || e['.name'],
			nodeOpt: e['.name'],
			nodeDefault: '',
			fakednsOpt: e['.name'] + '_fakedns',
			proxyTagOpt: e['.name'] + '_proxy_tag'
		}));
	shuntRules.push({
		id: '.default',
		remarks: _('Default'),
		nodeOpt: 'default_node',
		nodeDefault: '_direct',
		fakednsOpt: 'default_fakedns',
		proxyTagOpt: 'default_proxy_tag'
	});

	const nodeItemsBase = [
		{ value: '', label: _('Close (Not use)'), group: '' },
		{ value: '_default', label: _('Use default node'), group: '' },
		{ value: '_direct', label: _('Direct Connection'), group: '' },
		{ value: '_blackhole', label: _('Blackhole (Block)'), group: '' }
	];
	const nodeItemsDefault = nodeItemsBase.filter(i => i.value !== '_default');
	const proxyTagItems = [ { value: '', label: _('Close (Not use)'), group: '' } ];

	Object.keys(nodesList || {}).forEach(k => {
		if (k === 'shunt_list') return;
		(nodesList[k] || []).forEach(v => {
			const it = {
				value: v.id,
				label: v.remark,
				group: (v.group && v.group !== '') ? v.group : _('default')
			};
			nodeItemsBase.push(it);
			nodeItemsDefault.push(it);
			proxyTagItems.push(it);
		});
	});

	const tableOpt = tab
		? s.taboption(tab, form.DummyValue, '_shunt_rules_table_' + nodeId, ' ')
		: s.option(form.DummyValue, '_shunt_rules_table_' + nodeId, ' ');
	tableOpt.rawhtml = true;
	tableOpt.cfgvalue = () => '';
	tableOpt.renderWidget = () => {
		const tbody = E('tbody');
		shuntRules.forEach(rule => {
			const isDefault = rule.id === '.default';
			const nodeVal = uci.get('passwall2', nodeId, rule.nodeOpt) || rule.nodeDefault;
			const fakeVal = uci.get('passwall2', nodeId, rule.fakednsOpt) === '1';
			const proxyVal = uci.get('passwall2', nodeId, rule.proxyTagOpt) || '';

			const fakeCb = E('input', {
				type: 'checkbox',
				checked: fakeVal ? '' : null,
				change() {
					if (fakeCb.checked) uci.set('passwall2', nodeId, rule.fakednsOpt, '1');
					else uci.unset('passwall2', nodeId, rule.fakednsOpt);
				}
			});
			const fakeWrap = E('label', { style: 'display:inline-flex;align-items:center;gap:4px;' }, [ fakeCb ]);

			const proxyDd = createGroupedDropdown({
				value: proxyVal,
				items: proxyTagItems,
				onChange(v) {
					if (v) uci.set('passwall2', nodeId, rule.proxyTagOpt, v);
					else uci.unset('passwall2', nodeId, rule.proxyTagOpt);
				}
			});

			const syncRow = (val) => {
				const hideFake = (!val || val === '_direct');
				fakeWrap.style.visibility = hideFake ? 'hidden' : 'visible';
				if (hideFake) {
					fakeCb.checked = false;
					uci.unset('passwall2', nodeId, rule.fakednsOpt);
				}
				const hideProxy = (!val || val.startsWith('_') || val.startsWith('socks_') || !normalIds[val]);
				proxyDd.node.style.visibility = hideProxy ? 'hidden' : 'visible';
				if (hideProxy && proxyDd.getValue()) {
					proxyDd.setValue('', false);
					uci.unset('passwall2', nodeId, rule.proxyTagOpt);
				}
			};

			const nodeDd = createGroupedDropdown({
				value: nodeVal,
				items: isDefault ? nodeItemsDefault : nodeItemsBase,
				onChange(v) {
					if (v) uci.set('passwall2', nodeId, rule.nodeOpt, v);
					else uci.unset('passwall2', nodeId, rule.nodeOpt);
					syncRow(v);
				},
				extraButtons(actions, getVal) {
					const editA = E('a', {
						href: '#',
						click(ev) {
							ev.preventDefault();
							const v = getVal();
							if (!v || v.startsWith('_')) return;
							window.location.href = v.startsWith('socks_')
								? pw.url('socks_config', { id: v })
								: pw.url('node_config', { id: v });
						}
					}, _('Edit'));
					actions.appendChild(editA);
				}
			});

			syncRow(nodeVal);

			const labelEl = isDefault
				? E('span', { style: 'color:#fb6340;font-weight:600;' }, rule.remarks)
				: E('a', { href: pw.url('shunt_rules', { id: rule.id }), target: '_blank' }, rule.remarks);

			tbody.appendChild(E('tr', { class: 'tr' }, [
				E('td', { class: 'td' }, [ labelEl ]),
				E('td', { class: 'td' }, [ nodeDd.node ]),
				E('td', { class: 'td', style: 'text-align:center;' }, [ fakeWrap ]),
				E('td', { class: 'td' }, [ proxyDd.node ])
			]));
		});

		return E('table', { class: 'table pw-shunt-table pw-table-responsive' }, [
			E('thead', {}, [
				E('tr', { class: 'tr cbi-section-table-titles' }, [
					E('th', { class: 'th' }, _('Rule')),
					E('th', { class: 'th' }, _('Node')),
					E('th', { class: 'th', style: 'text-align:center;' }, E('span', { style: 'color:#FF8C00;' }, 'FakeDNS')),
					E('th', { class: 'th' }, E('span', { style: 'color:#fb6340;' }, _('Preproxy')))
				])
			]),
			tbody
		]);
	};
}

function attachExternalEdit(section, urlFn) {
	const orig = section.renderRowActions;
	section.renderRowActions = function(section_id) {
		const td = (typeof orig === 'function')
			? orig.apply(this, arguments)
			: E('td', { class: 'td cbi-section-actions' }, [ E('div', { class: 'pw-actions-cell' }) ]);
		const container = td.querySelector('div') || td;
		const editBtn = E('button', {
			type: 'button',
			class: 'btn cbi-button cbi-button-edit',
			click(ev) {
				ev.preventDefault();
				window.location.href = urlFn(section_id);
			}
		}, _('Edit'));
		const existingEdit = container.querySelector('.cbi-button-edit');
		if (existingEdit) {
			existingEdit.replaceWith(editBtn);
		} else {
			const delBtn = container.querySelector('.cbi-button-remove');
			if (delBtn) container.insertBefore(editBtn, delBtn);
			else container.appendChild(editBtn);
		}
		return td;
	};
}

return baseclass.extend({
	PWNodeListValue,
	PWNodeValue,
	PWNodeDynamicList,
	PWNodeMultiValue,
	PWTextValue,
	createGroupedDropdown,
	showGroupedPanel,
	initSortableTable,
	buildShuntOptions,
	attachExternalEdit
});
