'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

return baseclass.extend({
	typeName: 'Xray',
	label: 'Xray',

	isAvailable(env) {
		return !!(env && env.has_xray);
	},

	build(ctx) {
		const { s, sid, userList, validNodes, netInfo } = ctx;
		const cfg = 'passwall2_server';
		const ssMethods = [
			'aes-128-gcm', 'aes-256-gcm', 'chacha20-poly1305', 'xchacha20-poly1305',
			'2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm', '2022-blake3-chacha20-poly1305'
		];
		const headerTypes = [ 'none', 'srtp', 'utp', 'wechat-video', 'dtls', 'wireguard', 'dns' ];
		const alpnList = [
			[ 'default', _('Default') ], [ 'h3', 'h3' ], [ 'h2', 'h2' ], [ 'h3,h2', 'h3,h2' ],
			[ 'http/1.1', 'http/1.1' ], [ 'h2,http/1.1', 'h2,http/1.1' ], [ 'h3,h2,http/1.1', 'h3,h2,http/1.1' ]
		];

		let o = s.option(form.Flag, 'custom', _('Use Custom Config'));
		o = s.option(widgets.PWTextValue, 'config_str', _('Custom Config') + ' (JSON)');
		o.rows = 10; o.wrap = 'off'; o.datatype = 'json'; o.depends('custom', '1');
		o.cfgvalue = (section) => val.decodeBase64(uci.get(cfg, section, 'config_str') || '');
		o.write = (section, v) => uci.set(cfg, section, 'config_str', val.encodeBase64(String(v || '').trim()));

		const pOpt = s.option(form.ListValue, 'protocol', _('Protocol'));
		pOpt.depends('custom', '0');
		[
			[ 'vmess', 'Vmess' ], [ 'vless', 'VLESS' ], [ 'http', 'HTTP' ], [ 'socks', 'Socks' ],
			[ 'shadowsocks', 'Shadowsocks' ], [ 'trojan', 'Trojan' ], [ 'hysteria2', 'Hysteria2' ],
			[ 'wireguard', 'WireGuard' ], [ 'masque', 'MASQUE' ], [ 'tunnel', 'Tunnel' ]
		].forEach(([ k, l ]) => pOpt.value(k, l));

		o = s.option(form.Value, 'port', _('Listen Port')); o.datatype = 'port'; o.depends('custom', '0');

		const usersOpt = s.option(form.MultiValue, 'users', _('User'));
		userList.forEach(u => usersOpt.value(u['.name'], u.username));
		[ 'http', 'socks', 'shadowsocks', 'vmess', 'vless', 'trojan', 'hysteria2', 'wireguard', 'masque' ].forEach(p => usersOpt.depends('protocol', p));

		o = s.option(form.ListValue, 'd_protocol', _('Destination protocol'));
		o.value('tcp', 'TCP'); o.value('udp', 'UDP'); o.value('tcp,udp', 'TCP,UDP'); o.depends('protocol', 'tunnel');
		o = s.option(form.Value, 'd_address', _('Destination address')); o.depends('protocol', 'tunnel');
		o = s.option(form.Value, 'd_port', _('Destination port')); o.datatype = 'port'; o.depends('protocol', 'tunnel');

		o = s.option(form.Value, 'decryption', _('Encrypt Method') + ' (decryption)'); o.default = 'none'; o.depends('protocol', 'vless');
		o = s.option(form.ListValue, 'ss_method', _('Encrypt Method')); ssMethods.forEach(m => o.value(m)); o.depends('protocol', 'shadowsocks');
		o = s.option(form.Value, 'ss_password', _('Password')); o.depends('protocol', 'shadowsocks');
		o = s.option(form.ListValue, 'ss_network', _('Transport')); o.default = 'tcp,udp';
		o.value('tcp', 'TCP'); o.value('udp', 'UDP'); o.value('tcp,udp', 'TCP,UDP'); o.depends('protocol', 'shadowsocks');

		o = s.option(form.Flag, 'udp_forward', _('UDP Forward')); o.default = '1'; o.rmempty = false; o.depends('protocol', 'socks');
		o = s.option(form.ListValue, 'flow', _('flow')); o.default = ''; o.value('', _('Disable')); o.value('xtls-rprx-vision'); o.depends('protocol', 'vless');

		o = s.option(form.Flag, 'hysteria2_realms', _('Realms')); o.default = '0'; o.depends('protocol', 'hysteria2');
		o = s.option(form.Value, 'hysteria2_realm_url', _('Realm URL')); o.depends('hysteria2_realms', '1');
		o = s.option(form.DynamicList, 'hysteria2_realm_stun', _('Realm STUN')); o.depends('hysteria2_realms', '1');
		o = s.option(form.Flag, 'hysteria2_realm_upnp', _('Enable') + ' UPnP/NAT-PMP'); o.default = '0'; o.depends('hysteria2_realms', '1');
		o = s.option(form.ListValue, 'hysteria2_obfs_type', _('Obfs Type')); o.value('', _('Disable')); o.value('salamander'); o.value('gecko'); o.depends('protocol', 'hysteria2');
		o = s.option(form.Value, 'hysteria2_obfs_password', _('Obfs Password')); o.depends('hysteria2_obfs_type', 'salamander'); o.depends('hysteria2_obfs_type', 'gecko');
		o = s.option(form.Value, 'hysteria2_obfs_MinPacketSize', _('Gecko Packet Size (min)')); o.datatype = 'uinteger'; o.default = '512'; o.depends('hysteria2_obfs_type', 'gecko');
		o = s.option(form.Value, 'hysteria2_obfs_MaxPacketSize', _('Gecko Packet Size (max)')); o.datatype = 'uinteger'; o.default = '1200'; o.depends('hysteria2_obfs_type', 'gecko');
		o = s.option(form.Flag, 'hysteria2_ignore_client_bandwidth', _('Client BBR Flow Control')); o.default = '0'; o.depends('protocol', 'hysteria2');
		o = s.option(form.Value, 'hysteria2_up_mbps', _('Max upload Mbps')); o.depends({ protocol: 'hysteria2', hysteria2_ignore_client_bandwidth: '0' });
		o = s.option(form.Value, 'hysteria2_down_mbps', _('Max download Mbps')); o.depends({ protocol: 'hysteria2', hysteria2_ignore_client_bandwidth: '0' });

		o = s.option(form.Value, 'masque_path', _('MASQUE Path')); o.depends('protocol', 'masque');
		o = s.option(form.DynamicList, 'masque_address', _('MASQUE Address')); o.depends('protocol', 'masque');
		o = s.option(form.Value, 'masque_mtu', 'MTU'); o.datatype = 'uinteger'; o.default = '1280'; o.depends('protocol', 'masque');

		o = s.option(form.Flag, 'tls', 'TLS'); o.default = '0';
		[ 'vmess', 'vless', 'http', 'socks', 'shadowsocks', 'trojan' ].forEach(p => o.depends('protocol', p));

		o = s.option(form.Flag, 'reality', _('REALITY')); o.default = '0';
		[ 'raw', 'ws', 'grpc', 'httpupgrade', 'xhttp' ].forEach(t => o.depends({ tls: '1', transport: t }));
		o = s.option(form.Value, 'reality_private_key', _('Private Key')); o.depends('reality', '1');
		o = s.option(form.DynamicList, 'reality_shortId', _('Short Id')); o.depends('reality', '1');
		o = s.option(form.Value, 'reality_dest', _('Dest')); o.default = 'google.com:443'; o.depends('reality', '1');
		o = s.option(form.DynamicList, 'reality_serverNames', _('serverNames')); o.depends('reality', '1');
		o = s.option(form.Flag, 'use_mldsa65Seed', _('ML-DSA-65')); o.default = '0'; o.depends('reality', '1');
		o = s.option(widgets.PWTextValue, 'reality_mldsa65Seed', 'ML-DSA-65 ' + _('Private Key'));
		o.rows = 5; o.wrap = 'soft'; o.depends('use_mldsa65Seed', '1');
		o.write = (section, v) => uci.set(cfg, section, 'reality_mldsa65Seed', String(v || '').replace(/[\r\n]/g, '').trim());

		o = s.option(form.ListValue, 'alpn', 'alpn'); o.default = 'default';
		alpnList.forEach(([ k, l ]) => o.value(k, l)); o.depends({ tls: '1', reality: '0' });

		o = s.option(form.Flag, 'tls_use_pem', _('Use PEM'));
		o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'hysteria2'); o.depends('protocol', 'masque');
		o = s.option(form.Value, 'tls_certificateFile', _('Path to the certificate file'));
		o.default = '/etc/config/ssl/' + sid + '.crt';
		o.depends({ tls: '1', reality: '0', tls_use_pem: '0' });
		o.depends({ protocol: 'hysteria2', tls_use_pem: '0' }); o.depends({ protocol: 'masque', tls_use_pem: '0' });
		o = s.option(form.Value, 'tls_keyFile', _('Path to the private key file'));
		o.default = '/etc/config/ssl/' + sid + '.key';
		o.depends({ tls: '1', reality: '0', tls_use_pem: '0' });
		o.depends({ protocol: 'hysteria2', tls_use_pem: '0' }); o.depends({ protocol: 'masque', tls_use_pem: '0' });

		o = s.option(widgets.PWTextValue, 'tls_certificate', _('TLS Certificate (PEM)'));
		o.rows = 5; o.wrap = 'off'; o.depends('tls_use_pem', '1');
		o.cfgvalue = (section) => (uci.get(cfg, section, 'tls_certificate') || '').replace(/\\n/g, '\n');
		o.write = (section, v) => uci.set(cfg, section, 'tls_certificate', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));
		o = s.option(widgets.PWTextValue, 'tls_key', _('TLS Private Key (PEM)'));
		o.rows = 5; o.wrap = 'off'; o.depends('tls_use_pem', '1');
		o.cfgvalue = (section) => (uci.get(cfg, section, 'tls_key') || '').replace(/\\n/g, '\n');
		o.write = (section, v) => uci.set(cfg, section, 'tls_key', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

		o = s.option(form.Flag, 'ech', _('ECH')); o.default = '0'; o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'masque');
		o = s.option(widgets.PWTextValue, 'ech_key', _('ECH Key')); o.rows = 5; o.wrap = 'soft'; o.depends('ech', '1');
		o.write = (section, v) => uci.set(cfg, section, 'ech_key', String(v || '').replace(/[\r\n]/g, '').trim());

		o = s.option(form.ListValue, 'transport', _('Transport'));
		[ [ 'raw', 'RAW' ], [ 'mkcp', 'mKCP' ], [ 'ws', 'WebSocket' ], [ 'grpc', 'gRPC' ], [ 'httpupgrade', 'HttpUpgrade' ], [ 'xhttp', 'XHTTP' ] ].forEach(([ k, l ]) => o.value(k, l));
		[ 'vmess', 'vless', 'socks', 'shadowsocks', 'trojan' ].forEach(p => o.depends('protocol', p));

		o = s.option(form.Value, 'ws_host', _('WebSocket Host')); o.depends('transport', 'ws');
		o = s.option(form.Value, 'ws_path', _('WebSocket Path')); o.depends('transport', 'ws');
		o = s.option(form.Value, 'httpupgrade_host', _('HttpUpgrade Host')); o.depends('transport', 'httpupgrade');
		o = s.option(form.Value, 'httpupgrade_path', _('HttpUpgrade Path')); o.placeholder = '/'; o.depends('transport', 'httpupgrade');
		o = s.option(form.Value, 'xhttp_host', _('XHTTP Host')); o.depends('transport', 'xhttp');
		o = s.option(form.Value, 'xhttp_path', _('XHTTP Path')); o.placeholder = '/'; o.depends('transport', 'xhttp');
		o = s.option(form.Value, 'xhttp_maxuploadsize', _('maxUploadSize')); o.default = '1000000'; o.depends('transport', 'xhttp');
		o = s.option(form.Value, 'xhttp_maxconcurrentuploads', _('maxConcurrentUploads')); o.default = '10'; o.depends('transport', 'xhttp');
		o = s.option(form.ListValue, 'tcp_guise', _('Camouflage Type')); o.value('none'); o.value('http'); o.depends('transport', 'raw');
		o = s.option(form.DynamicList, 'tcp_guise_http_host', _('HTTP Host')); o.depends('tcp_guise', 'http');
		o = s.option(form.DynamicList, 'tcp_guise_http_path', _('HTTP Path')); o.depends('tcp_guise', 'http');
		o = s.option(form.ListValue, 'mkcp_guise', _('Camouflage Type')); headerTypes.forEach(h => o.value(h)); o.depends('transport', 'mkcp');
		o = s.option(form.Value, 'mkcp_domain', _('Camouflage Domain')); o.depends('mkcp_guise', 'dns');
		o = s.option(form.Value, 'mkcp_mtu', _('KCP MTU')); o.datatype = 'uinteger'; o.default = '1350'; o.depends('transport', 'mkcp');
		o = s.option(form.Value, 'mkcp_seed', _('KCP Seed')); o.depends('transport', 'mkcp');
		o = s.option(form.Value, 'grpc_serviceName', 'ServiceName'); o.depends('transport', 'grpc');

		o = s.option(form.Flag, 'use_finalmask', 'FinalMask'); o.default = '0';
		[ 'vmess', 'vless', 'trojan', 'shadowsocks' ].forEach(p => o.depends({ custom: '0', protocol: p }));
		o.depends({ custom: '0', protocol: 'hysteria2', hysteria2_realms: '0' });
		o = s.option(widgets.PWTextValue, 'finalmask', 'FinalMask JSON');
		o.rows = 10; o.wrap = 'off'; o.datatype = 'json'; o.depends('use_finalmask', '1');
		o.cfgvalue = (section) => val.decodeBase64(uci.get(cfg, section, 'finalmask') || '');
		o.write = (section, v) => uci.set(cfg, section, 'finalmask', val.encodeBase64(String(v || '').trim()));

		o = s.option(form.Flag, 'acceptProxyProtocol', _('acceptProxyProtocol')); o.default = '0'; o.depends('transport', 'raw'); o.depends('transport', 'ws');
		o = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open')); o.default = '0';
		[ 'vmess', 'vless', 'shadowsocks', 'trojan' ].forEach(p => o.depends({ custom: '0', protocol: p }));

		o = s.option(form.Flag, 'fallback', _('Fallback')); o.depends({ protocol: 'vless', transport: 'raw' }); o.depends({ protocol: 'trojan', transport: 'raw' });
		o = s.option(form.DynamicList, 'fallback_list', 'Fallback', _('format: dest,path,xver')); o.depends('fallback', '1');

		o = s.option(form.Value, 'wireguard_mtu', 'MTU'); o.default = '1420'; o.depends('protocol', 'wireguard');
		o = s.option(form.Value, 'wireguard_private_key', _('Private Key')); o.datatype = 'base64'; o.depends('protocol', 'wireguard');
		o = s.option(form.Value, 'wireguard_public_key', _('Public Key')); o.datatype = 'base64'; o.depends('protocol', 'wireguard');
		o = s.option(form.Button, '_gen_wg', _('Generate key')); o.inputtitle = _('Generate key'); o.depends('protocol', 'wireguard');
		o.onclick = () => pw.genWireguardKey().then(r => {
			if (r && r.code === 1 && r.data) {
				const priv = document.getElementById('cbid.' + cfg + '.' + sid + '.wireguard_private_key');
				const pub = document.getElementById('cbid.' + cfg + '.' + sid + '.wireguard_public_key');
				if (priv) priv.value = r.data.private_key;
				if (pub) pub.value = r.data.public_key;
			}
		});

		o = s.option(form.Flag, 'firewall_allow', _('Firewall Allow')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Value, 'firewall_allow_src', _('Source zone')); o.default = 'wan';
		(netInfo.firewall_zones || [ 'wan', 'lan' ]).forEach(z => o.value(z));
		o.depends({ custom: '0', firewall_allow: '1' });
		o = s.option(form.Flag, 'accept_lan', _('Accept LAN Access')); o.default = '0'; o.depends('custom', '0');

		const outItems = nodesHelper.buildGroupedItems(validNodes.filter(n => n.node_type === 'normal' && n.type === 'Xray'), {
			staticItems: [
				{ value: '', label: _('Close') },
				{ value: '_socks', label: _('Custom Socks') },
				{ value: '_http', label: _('Custom HTTP') },
				{ value: '_iface', label: _('Custom Interface') }
			]
		});
		const outOpt = s.option(widgets.PWNodeListValue, 'outbound_node', _('outbound node'));
		outOpt.setItems(outItems); outOpt.depends('custom', '0');

		o = s.option(form.Value, 'outbound_node_address', _('Address (Support Domain Name)')); o.depends('outbound_node', '_socks'); o.depends('outbound_node', '_http');
		o = s.option(form.Value, 'outbound_node_port', _('Port')); o.datatype = 'port'; o.depends('outbound_node', '_socks'); o.depends('outbound_node', '_http');
		o = s.option(form.Value, 'outbound_node_username', _('Username')); o.depends('outbound_node', '_socks'); o.depends('outbound_node', '_http');
		o = s.option(form.Value, 'outbound_node_password', _('Password')); o.password = true; o.depends('outbound_node', '_socks'); o.depends('outbound_node', '_http');
		o = s.option(form.Value, 'outbound_node_iface', _('Interface')); o.depends('outbound_node', '_iface');
		(netInfo.devices || []).forEach(d => o.value(d.name, d.label));

		o = s.option(form.Flag, 'log', _('Log')); o.default = '1'; o.rmempty = false;
		o = s.option(form.ListValue, 'loglevel', _('Log Level')); o.default = 'warning';
		[ 'debug', 'info', 'warning', 'error' ].forEach(v => o.value(v)); o.depends('log', '1');
	}
});
