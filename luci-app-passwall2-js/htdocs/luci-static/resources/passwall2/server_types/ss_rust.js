'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.validators as val';
'require passwall2.widgets as widgets';

return baseclass.extend({
	typeName: 'SS-Rust',
	label: 'Shadowsocks Rust',

	isAvailable(env) {
		return !!(env && env.has_ssserver);
	},

	build(ctx) {
		const { s, userList, netInfo } = ctx;
		const cfg = 'passwall2_server';
		const methods = [
			'plain', 'none', 'aes-128-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305',
			'2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm',
			'2022-blake3-chacha8-poly1305', '2022-blake3-chacha20-poly1305'
		];

		let o = s.option(form.Flag, 'custom', _('Use Custom Config'));
		o = s.option(widgets.PWTextValue, 'config_str', _('Custom Config') + ' (JSON)');
		o.rows = 10; o.wrap = 'off'; o.datatype = 'json'; o.depends('custom', '1');
		o.cfgvalue = (section) => val.decodeBase64(uci.get(cfg, section, 'config_str') || '');
		o.write = (section, v) => uci.set(cfg, section, 'config_str', val.encodeBase64(String(v || '').trim()));

		o = s.option(form.Value, 'port', _('Listen Port')); o.datatype = 'port'; o.depends('custom', '0');
		o = s.option(form.ListValue, 'user', _('User')); o.depends('custom', '0');
		userList.forEach(u => o.value(u['.name'], u.username));

		o = s.option(form.ListValue, 'method', _('Encrypt Method')); o.depends('custom', '0');
		methods.forEach(m => o.value(m));

		o = s.option(form.Value, 'timeout', _('Connection Timeout')); o.datatype = 'uinteger'; o.default = '300'; o.depends('custom', '0');
		o = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Flag, 'firewall_allow', _('Firewall Allow')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Value, 'firewall_allow_src', _('Source zone')); o.default = 'wan';
		(netInfo.firewall_zones || [ 'wan', 'lan' ]).forEach(z => o.value(z));
		o.depends({ custom: '0', firewall_allow: '1' });
		o = s.option(form.Flag, 'log', _('Log')); o.default = '1'; o.rmempty = false;
	}
});
