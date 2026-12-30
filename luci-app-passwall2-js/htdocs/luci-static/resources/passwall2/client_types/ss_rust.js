'use strict';
'require baseclass';
'require form';
'require passwall2.validators as val';

return baseclass.extend({
	typeName: 'SS-Rust',
	label: 'Shadowsocks Rust',

	isAvailable(env) {
		return !!(env && env.has_sslocal);
	},

	build(ctx) {
		const { s, env } = ctx;
		const methods = [
			'none', 'plain',
			'aes-128-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305',
			'2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm',
			'2022-blake3-chacha8-poly1305', '2022-blake3-chacha20-poly1305'
		];

		s.option(form.Value, 'address', _('Address (Support Domain Name)'));

		let o = s.option(form.Value, 'port', _('Port'));
		o.datatype = 'port';

		o = s.option(form.Value, 'password', _('Password'));
		o.password = true;

		o = s.option(form.Value, 'method', _('Encrypt Method'));
		methods.forEach(m => o.value(m));

		o = s.option(form.Value, 'timeout', _('Connection Timeout'));
		o.datatype = 'uinteger';
		o.default = '300';

		o = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open'), _('Need node support required'));
		o.default = '0';

		o = s.option(form.Flag, 'plugin_enabled', _('plugin'));
		o.default = '0';

		o = s.option(form.Value, 'plugin', 'SIP003 ' + _('plugin'), _('Supports custom SIP003 plugins, Make sure the plugin is installed.'));
		o.default = 'none';
		o.value('none', _('none'));
		const bins = env.bins || {};
		[ 'xray-plugin', 'v2ray-plugin', 'obfs-local', 'shadow-tls' ].forEach(b => {
			if (bins[b]) o.value(b);
		});
		o.depends('plugin_enabled', '1');

		o = s.option(form.Value, 'plugin_opts', _('opts'));
		o.depends('plugin_enabled', '1');
		void val;
	}
});
