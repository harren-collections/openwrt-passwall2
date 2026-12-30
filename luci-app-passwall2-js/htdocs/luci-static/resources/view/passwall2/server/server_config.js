'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.server_types.singbox as singboxType';
'require passwall2.server_types.xray as xrayType';
'require passwall2.server_types.ss_rust as ssRustType';
'require passwall2.server_types.ssr as ssrType';

const TYPE_MODULES = [ singboxType, xrayType, ssRustType, ssrType ];

return view.extend({
	load() {
		pw.loadCSS();
		this.sid = pw.getQueryParam('id');
		return Promise.all([
			uci.load('passwall2_server'),
			pw.getEnv(),
			pw.getValidNodes(),
			pw.getNetworkInfo()
		]);
	},

	render(data) {
		const sid = this.sid;
		const cfg = 'passwall2_server';
		if (!sid || !uci.get(cfg, sid)) {
			window.location.href = pw.url('server');
			return E('div');
		}
		const env = data[1] || {};
		const validNodes = (data[2] && data[2].nodes) || [];
		const netInfo = data[3] || {};
		const userList = uci.sections(cfg, 'user') || [];
		const available = TYPE_MODULES.filter(m => m.isAvailable(env));
		if (!available.length) {
			return E('div', { class: 'cbi-section' }, [
				E('p', { class: 'pw-red' }, _('No server binary found (sing-box / xray / ssserver / ssr-server).'))
			]);
		}

		const previewType = pw.getQueryParam('pw_type');
		let activeType = (previewType && available.some(x => x.typeName === previewType))
			? previewType
			: (uci.get(cfg, sid, 'type') || available[0].typeName);
		if (!available.some(x => x.typeName === activeType)) activeType = available[0].typeName;
		const activeMod = available.find(x => x.typeName === activeType);

		const m = new form.Map(cfg);
		const origSave = m.save;
		m.save = function() {
			return origSave.apply(this, arguments).then(res => {
				pw.replaceQueryParams({ pw_type: null });
				return res;
			});
		};
		const s = m.section(form.NamedSection, sid, 'server', _('Server Config'));
		s.addremove = false;

		let o = s.option(form.Flag, 'enable', _('Enable'));
		o.default = '1'; o.rmempty = false;

		o = s.option(form.Value, 'remarks', _('Remarks'));
		o.default = _('Remarks'); o.rmempty = false;

		const typeOpt = s.option(form.ListValue, 'type', _('Type'));
		available.forEach(mod => typeOpt.value(mod.typeName, mod.label));
		typeOpt.cfgvalue = () => activeType;
		if (previewType || !uci.get(cfg, sid, 'type')) typeOpt.forcewrite = true;
		typeOpt.onchange = (ev, section, newType) => {
			if (newType && newType !== activeType) {
				pw.go('server_config', { id: sid, pw_type: newType });
			}
		};

		activeMod.build({ m, s, sid, env, userList, validNodes, netInfo });

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('server'); } }, '← ' + _('Back to Server-Side'))
		]);

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
