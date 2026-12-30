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
			pw.getEnv()
		]);
	},

	render(data) {
		const env = data[1] || {};
		const types = nodesHelper.getSubscribeTypeOptions(env);
		const anyType = [ 'ss', 'trojan', 'vmess', 'vless', 'hy2', 'other' ].some(k => types[k].length > 0);

		const m = new form.Map('passwall2');
		m.onSave = () => {
			uci.sections('passwall2', 'subscribe_list').forEach(e => {
				uci.unset('passwall2', e['.name'], 'md5');
			});
		};

		const s = m.section(form.NamedSection, '@global_subscribe[0]', 'global_subscribe');

		let o = s.option(form.ListValue, 'filter_keyword_mode', _('Filter keyword Mode'));
		o.value('0', _('Close'));
		o.value('1', _('Discard List'));
		o.value('2', _('Keep List'));
		o.value('3', _('Discard List,But Keep List First'));
		o.value('4', _('Keep List,But Discard List First'));

		o = s.option(form.DynamicList, 'filter_discard_list', _('Discard List'));
		o = s.option(form.DynamicList, 'filter_keep_list', _('Keep List'));

		const addTypeOpt = (opt, label, list) => {
			if (!list.length) return null;
			const optObj = s.option(form.ListValue, opt, _('%s Node Use Type').format(label));
			optObj.value('', _('Auto'));
			list.forEach(v => optObj.value(v));
			return optObj;
		};
		let lastType = null;
		[
			[ 'ss_type', 'Shadowsocks', types.ss ],
			[ 'trojan_type', 'Trojan', types.trojan ],
			[ 'vmess_type', 'VMess', types.vmess ],
			[ 'vless_type', 'VLESS', types.vless ],
			[ 'hysteria2_type', 'Hysteria2', types.hy2 ],
			[ 'other_type', _('Other'), types.other ]
		].forEach(([ k, l, list ]) => {
			const x = addTypeOpt(k, l, list);
			if (x) lastType = x;
		});
		if (anyType && lastType) {
			lastType.description = '<span style="color:#fb6340;">' + _('The configured type also applies to the core specified when manually importing nodes.') + '</span>';
		}

		o = s.option(form.Button, '_del_all', _('Delete All Subscribe Node'));
		o.inputtitle = _('Delete All Subscribe Node');
		o.inputstyle = 'remove';
		o.onclick = () => {
			if (!confirm(_('Are you sure you want to delete all subscribed nodes?'))) return;
			pw.subscribeDelAll().then(() => window.location.reload());
		};

		o = s.option(form.Button, '_manual_all', _('Manual subscription All'));
		o.inputtitle = _('Manual subscription All');
		o.inputstyle = 'apply';
		o.onclick = () => {
			const secs = uci.sections('passwall2', 'subscribe_list');
			const ids = [], urls = [];
			for (const sec of secs) {
				const id = sec['.name'];
				const inp = document.getElementById('cbid.passwall2.' + id + '.url');
				const u = (inp ? inp.value : (sec.url || '')).trim();
				if (!u) { alert(_('Subscribe URL cannot be empty.')); return; }
				ids.push(id);
				urls.push(u);
			}
			if (!ids.length) return;
			pw.subscribeManualAll(ids, urls).then(res => {
				if (!res || !res.success) alert((res && res.msg) || _('Operation failed'));
				else window.location.href = pw.url('log');
			});
		};

		const sList = m.section(form.TableSection, 'subscribe_list', '',
			'<span style="color:#fb6340;">' + _('When adding a new subscription, please save and apply before manually subscribing. If you only change the subscription URL, you can subscribe manually, and the system will save it automatically.') + '</span>');
		sList.anonymous = true;
		sList.addremove = true;
		sList.sortable = true;
		sList.extedit = (sid) => pw.url('node_subscribe_config', { id: sid });
		widgets.attachExternalEdit(sList, (sid) => pw.url('node_subscribe_config', { id: sid }));
		sList.handleAdd = () => {
			pw.genRandomCharRpc(5).then(res => {
				const uid = 'sub_' + (res && res.result ? res.result : pw.genRandomChar(5));
				uci.add('passwall2', 'subscribe_list', uid);
				uci.set('passwall2', uid, 'hysteria_up_mbps', '100');
				uci.set('passwall2', uid, 'hysteria_down_mbps', '100');
				return uci.save().then(() => { window.location.href = pw.url('node_subscribe_config', { id: uid }); });
			});
		};

		o = sList.option(form.Value, 'remark', _('Remarks'));
		o.rmempty = false;
		o.validate = (sid, v) => {
			v = String(v || '').trim();
			if (!v) return _('Remark cannot be empty.');
			if (v.toLowerCase() === 'default') return _('This remark already exists, please change a new remark.');
			const dup = uci.sections('passwall2', 'subscribe_list').some(e => e['.name'] !== sid && e.remark && e.remark.toLowerCase() === v.toLowerCase());
			if (dup) return _('This remark already exists, please change a new remark.');
			return true;
		};
		o.write = (sid, v) => {
			const old = uci.get('passwall2', sid, 'remark') || '';
			const trimmed = String(v || '').trim();
			if (old && old !== trimmed) nodesHelper.renameGroupReferences(old, trimmed);
			uci.set('passwall2', sid, 'remark', trimmed);
		};

		o = sList.option(form.DummyValue, '_info', _('Subscribe Info'));
		o.rawhtml = true;
		o.cfgvalue = (sid) => {
			const remark = uci.get('passwall2', sid, 'remark') || '';
			let str = uci.get('passwall2', sid, 'rem_traffic') || '';
			const exp = uci.get('passwall2', sid, 'expired_date') || '';
			if (exp) str += (str ? '/' : '') + exp;
			const count = uci.sections('passwall2', 'nodes').filter(n => n.group && n.group.toLowerCase() === remark.toLowerCase()).length;
			return _('Node num') + ': ' + count + (str ? '<br>' + str : '');
		};

		o = sList.option(form.Value, 'url', _('Subscribe URL'));
		o.rmempty = false;

		o = sList.option(form.Button, '_remove_nodes', _('Delete the subscribed node'));
		o.inputtitle = _('Delete the subscribed node');
		o.inputstyle = 'remove';
		o.onclick = (ev, sid) => {
			const remark = uci.get('passwall2', sid, 'remark') || '';
			if (!confirm(_('Delete the subscribed node') + ': ' + remark + ' ?')) return;
			pw.subscribeDelNode(remark).then(() => window.location.reload());
		};

		o = sList.option(form.Button, '_manual_sub', _('Manual subscription'));
		o.inputtitle = _('Manual subscription');
		o.inputstyle = 'apply';
		o.onclick = (ev, sid) => {
			const inp = document.getElementById('cbid.passwall2.' + sid + '.url');
			const u = (inp ? inp.value : (uci.get('passwall2', sid, 'url') || '')).trim();
			if (!u) { alert(_('Subscribe URL cannot be empty.')); return; }
			pw.subscribeManual(sid, u).then(res => {
				if (!res || !res.success) alert((res && res.msg) || _('Operation failed'));
				else window.location.href = pw.url('log');
			});
		};

		return m.render();
	}
});
