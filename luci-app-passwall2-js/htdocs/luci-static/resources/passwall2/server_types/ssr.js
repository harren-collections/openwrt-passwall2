'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.validators as val';
'require passwall2.widgets as widgets';

return baseclass.extend({
	typeName: 'SSR',
	label: 'ShadowsocksR',

	isAvailable(env) {
		return !!(env && env.has_ssr_server);
	},

	build(ctx) {
		const { s, userList, netInfo } = ctx;
		const cfg = 'passwall2_server';
		const methods = [
			'none', 'table', 'rc2-cfb', 'rc4', 'rc4-md5', 'rc4-md5-6', 'aes-128-cfb',
			'aes-192-cfb', 'aes-256-cfb', 'aes-128-ctr', 'aes-192-ctr', 'aes-256-ctr',
			'bf-cfb', 'camellia-128-cfb', 'camellia-192-cfb', 'camellia-256-cfb',
			'cast5-cfb', 'des-cfb', 'idea-cfb', 'seed-cfb', 'salsa20', 'chacha20', 'chacha20-ietf'
		];
		const protocols = [
			'origin', 'verify_simple', 'verify_deflate', 'verify_sha1', 'auth_simple',
			'auth_sha1', 'auth_sha1_v2', 'auth_sha1_v4', 'auth_aes128_md5',
			'auth_aes128_sha1', 'auth_chain_a', 'auth_chain_b', 'auth_chain_c',
			'auth_chain_d', 'auth_chain_e', 'auth_chain_f'
		];
		const obfsList = [
			'plain', 'http_simple', 'http_post', 'random_head', 'tls_simple',
			'tls1.0_session_auth', 'tls1.2_ticket_auth'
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
		o = s.option(form.ListValue, 'protocol', _('Protocol')); o.depends('custom', '0');
		protocols.forEach(p => o.value(p));
		o = s.option(form.Value, 'protocol_param', _('Protocol_param')); o.depends('custom', '0');
		o = s.option(form.ListValue, 'obfs', _('Obfs')); o.depends('custom', '0');
		obfsList.forEach(v => o.value(v));
		o = s.option(form.Value, 'obfs_param', _('Obfs_param')); o.depends('custom', '0');
		o = s.option(form.Value, 'timeout', _('Connection Timeout')); o.datatype = 'uinteger'; o.default = '300'; o.depends('custom', '0');
		o = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Flag, 'udp_forward', _('UDP Forward')); o.default = '1'; o.rmempty = false;
		o = s.option(form.Flag, 'firewall_allow', _('Firewall Allow')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Value, 'firewall_allow_src', _('Source zone')); o.default = 'wan';
		(netInfo.firewall_zones || [ 'wan', 'lan' ]).forEach(z => o.value(z));
		o.depends({ custom: '0', firewall_allow: '1' });
		o = s.option(form.Flag, 'log', _('Log')); o.default = '1'; o.rmempty = false;
	}
});
