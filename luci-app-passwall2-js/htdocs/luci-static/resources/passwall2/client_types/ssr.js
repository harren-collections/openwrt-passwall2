'use strict';
'require baseclass';
'require form';

return baseclass.extend({
	typeName: 'SSR',
	label: 'ShadowsocksR Libev',

	isAvailable(env) {
		return !!(env && env.has_ssr_local);
	},

	build(ctx) {
		const { s } = ctx;
		const methods = [
			'none', 'table', 'rc2-cfb', 'rc4', 'rc4-md5', 'rc4-md5-6', 'aes-128-cfb',
			'aes-192-cfb', 'aes-256-cfb', 'aes-128-ctr', 'aes-192-ctr', 'aes-256-ctr',
			'bf-cfb', 'camellia-128-cfb', 'camellia-192-cfb', 'camellia-256-cfb',
			'cast5-cfb', 'des-cfb', 'idea-cfb', 'seed-cfb', 'salsa20', 'chacha20',
			'chacha20-ietf'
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

		s.option(form.Value, 'address', _('Address (Support Domain Name)'));

		let o = s.option(form.Value, 'port', _('Port'));
		o.datatype = 'port';

		o = s.option(form.Value, 'password', _('Password'));
		o.password = true;

		o = s.option(form.ListValue, 'method', _('Encrypt Method'));
		methods.forEach(m => o.value(m));

		o = s.option(form.ListValue, 'protocol', _('Protocol'));
		protocols.forEach(p => o.value(p));

		s.option(form.Value, 'protocol_param', _('Protocol_param'));

		o = s.option(form.ListValue, 'obfs', _('Obfs'));
		obfsList.forEach(v => o.value(v));

		s.option(form.Value, 'obfs_param', _('Obfs_param'));

		o = s.option(form.Value, 'timeout', _('Connection Timeout'));
		o.datatype = 'uinteger';
		o.default = '300';

		o = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open'), _('Need node support required'));
		o.default = '0';
	}
});
