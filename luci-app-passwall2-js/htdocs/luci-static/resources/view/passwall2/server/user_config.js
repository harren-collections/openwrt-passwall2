'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';

return view.extend({
	load() {
		pw.loadCSS();
		this.sid = pw.getQueryParam('id');
		return Promise.all([
			uci.load('passwall2_server'),
			pw.genUuid()
		]);
	},

	render(data) {
		const sid = this.sid;
		const cfg = 'passwall2_server';
		if (!sid || !uci.get(cfg, sid)) {
			window.location.href = pw.url('server');
			return E('div');
		}
		const generatedUuid = (data[1] && data[1].uuid) || '';

		const m = new form.Map(cfg);
		const s = m.section(form.NamedSection, sid, 'user', _('User Config'));
		s.addremove = false;

		let o = s.option(form.Value, 'username', _('Username'));
		o.datatype = 'and(uciname,maxlength(24))';
		o.rmempty = false;
		o.validate = (section, v) => {
			const dup = uci.sections(cfg, 'user').some(u => u['.name'] !== section && u.username === v);
			if (dup) return _('This username already exists.');
			return true;
		};

		o = s.option(form.Value, 'password', _('Password'));
		o.rmempty = false;

		o = s.option(form.Value, 'uuid', 'UUID');
		o.datatype = 'uuid';
		o.default = generatedUuid;
		o.rmempty = false;

		o = s.option(form.Value, 'wireguard_public_key', 'Wireguard ' + _('Public Key'));
		o.datatype = 'base64';

		o = s.option(form.Value, 'wireguard_private_key', 'Wireguard ' + _('Private Key'));
		o.datatype = 'base64';

		o = s.option(form.Button, '_gen_wg', _('Generate key'));
		o.inputtitle = _('Generate key');
		o.onclick = () => pw.genWireguardKey().then(res => {
			if (res && res.code === 1 && res.data) {
				const priv = document.getElementById('cbid.' + cfg + '.' + sid + '.wireguard_private_key');
				const pub = document.getElementById('cbid.' + cfg + '.' + sid + '.wireguard_public_key');
				if (priv) priv.value = res.data.private_key;
				if (pub) pub.value = res.data.public_key;
			} else {
				alert(_('Error'));
			}
		});

		o = s.option(form.Value, 'wireguard_pre_shared_key', 'Wireguard ' + _('Pre shared key'));
		o.datatype = 'base64';

		o = s.option(form.DynamicList, 'allowed_ips', 'Wireguard ' + _('Allowed IPs'));

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('server'); } }, '← ' + _('Back to Server-Side'))
		]);
		void val;

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
