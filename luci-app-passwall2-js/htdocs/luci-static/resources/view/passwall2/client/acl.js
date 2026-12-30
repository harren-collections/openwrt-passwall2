'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.widgets as widgets';

return view.extend({
	load() {
		pw.loadCSS();
		return uci.load('passwall2');
	},

	render() {
		const m = new form.Map('passwall2');

		const sMain = m.section(form.NamedSection, '@global[0]', 'global', _('ACLs'),
			'<span style="color:#fb6340;">' + _('ACLs is a tools which used to designate specific IP proxy mode.') + '</span>');
		let o = sMain.option(form.Flag, 'acl_enable', _('Main switch'));
		o.rmempty = false; o.default = '0';

		const s = m.section(form.TableSection, 'acl_rule');
		s.anonymous = true;
		s.addremove = true;
		s.sortable = true;
		s.extedit = (sid) => pw.url('acl_config', { id: sid });
		widgets.attachExternalEdit(s, (sid) => pw.url('acl_config', { id: sid }));
		s.handleAdd = () => {
			pw.genRandomCharRpc(5).then(res => {
				const uid = 'acl_' + (res && res.result ? res.result : pw.genRandomChar(5));
				uci.add('passwall2', 'acl_rule', uid);
				uci.set('passwall2', uid, 'enabled', '1');
				return uci.save().then(() => { window.location.href = pw.url('acl_config', { id: uid }); });
			});
		};

		o = s.option(form.Flag, 'enabled', _('Enable'));
		o.default = '1'; o.rmempty = false;

		o = s.option(form.Value, 'remarks', _('Remarks'));
		o.rmempty = true;

		o = s.option(form.DummyValue, 'interface', _('Source Interface'));
		o.cfgvalue = (sid) => uci.get('passwall2', sid, 'interface') || _('All');

		o = s.option(form.DummyValue, 'sources', _('Source'));
		o.rawhtml = true;
		o.cfgvalue = (sid) => {
			const v = uci.get('passwall2', sid, 'sources');
			if (Array.isArray(v)) return v.join('<br/>');
			return v || '';
		};

		o = s.option(form.DummyValue, 'mode', _('Mode'));
		o.cfgvalue = (sid) => {
			const v = uci.get('passwall2', sid, 'mode') || '0';
			if (v === '1') return _('Proxy');
			if (v === '2') return _('Proxy') + ' ' + _('Use global config');
			return _('No Proxy');
		};

		return m.render();
	}
});
