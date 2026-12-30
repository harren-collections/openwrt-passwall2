'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

function compareVersions(v1, v2) {
	const a = String(v1 || '').replace(/^v/, '').split('.').map(x => parseInt(x, 10) || 0);
	const b = String(v2 || '').replace(/^v/, '').split('.').map(x => parseInt(x, 10) || 0);
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const x = a[i] || 0, y = b[i] || 0;
		if (x !== y) return x - y;
	}
	return 0;
}

return baseclass.extend({
	typeName: 'sing-box',
	label: 'Sing-Box',

	isAvailable(env) {
		return !!(env && env.has_singbox);
	},

	build(ctx) {
		const { s, sid, env, userList, validNodes, netInfo } = ctx;
		const cfg = 'passwall2_server';
		const tags = env.singbox_tags || '';
		const ver = (env.singbox_version || '').replace(/^v/, '');
		const ge114 = compareVersions(ver, '1.14.0') >= 0;
		const ge115 = compareVersions(ver, '1.15.0') >= 0;
		const hasQuic = tags.includes('with_quic');
		const hasUtls = tags.includes('with_utls');
		const hasWg = tags.includes('with_wireguard');

		const ssMethods = [
			'none', 'aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305',
			'xchacha20-ietf-poly1305', '2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm', '2022-blake3-chacha20-poly1305'
		];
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
			[ 'direct', 'Direct' ], [ 'mixed', 'Mixed' ], [ 'socks', 'Socks' ], [ 'http', 'HTTP' ],
			[ 'shadowsocks', 'Shadowsocks' ], [ 'vmess', 'Vmess' ], [ 'vless', 'VLESS' ],
			[ 'trojan', 'Trojan' ], [ 'naive', 'Naive' ], [ 'anytls', 'AnyTLS' ]
		].forEach(([ k, l ]) => pOpt.value(k, l));
		if (hasQuic) {
			pOpt.value('hysteria', 'Hysteria');
			pOpt.value('tuic', 'TUIC');
			pOpt.value('hysteria2', 'Hysteria2');
			if (ge115) pOpt.value('masque', 'MASQUE');
		}
		if (hasWg) pOpt.value('wireguard', 'WireGuard');
		if (ge114) pOpt.value('snell', 'Snell');

		o = s.option(form.Value, 'port', _('Listen Port'));
		o.datatype = 'port'; o.depends('custom', '0');

		const usersOpt = s.option(form.MultiValue, 'users', _('User'));
		userList.forEach(u => usersOpt.value(u['.name'], u.username));
		[ 'mixed', 'socks', 'http', 'shadowsocks', 'vmess', 'vless', 'trojan', 'naive', 'anytls' ].forEach(p => usersOpt.depends('protocol', p));
		if (hasQuic) {
			[ 'hysteria', 'tuic', 'hysteria2' ].forEach(p => usersOpt.depends('protocol', p));
			if (ge115) usersOpt.depends('protocol', 'masque');
		}
		if (hasWg) usersOpt.depends('protocol', 'wireguard');
		if (ge114) usersOpt.depends('protocol', 'snell');

		if (hasQuic) {
			o = s.option(form.Value, 'hysteria_obfs', _('Obfs Password')); o.depends('protocol', 'hysteria');
			o = s.option(form.Value, 'hysteria_up_mbps', _('Max upload Mbps')); o.default = '100'; o.depends('protocol', 'hysteria');
			o = s.option(form.Value, 'hysteria_down_mbps', _('Max download Mbps')); o.default = '100'; o.depends('protocol', 'hysteria');
			o = s.option(form.Value, 'hysteria_recv_window_conn', _('QUIC stream receive window')); o.depends('protocol', 'hysteria');
			o = s.option(form.Value, 'hysteria_recv_window_client', _('QUIC connection receive window')); o.depends('protocol', 'hysteria');
			o = s.option(form.Value, 'hysteria_max_conn_client', _('QUIC concurrent bidirectional streams')); o.default = '1024'; o.depends('protocol', 'hysteria');
			o = s.option(form.Flag, 'hysteria_disable_mtu_discovery', _('Disable MTU detection')); o.depends('protocol', 'hysteria');

			o = s.option(form.ListValue, 'tuic_congestion_control', _('Congestion control algorithm'));
			o.default = 'cubic'; o.value('bbr', _('BBR')); o.value('cubic', _('CUBIC')); o.value('new_reno', _('New Reno')); o.depends('protocol', 'tuic');
			o = s.option(form.Flag, 'tuic_zero_rtt_handshake', _('Enable 0-RTT QUIC handshake')); o.default = '0'; o.depends('protocol', 'tuic');
			o = s.option(form.Value, 'tuic_heartbeat', _('Heartbeat interval(second)')); o.datatype = 'uinteger'; o.default = '3'; o.depends('protocol', 'tuic');
			o = s.option(form.ListValue, 'tuic_alpn', _('QUIC TLS ALPN')); o.default = 'default';
			alpnList.concat([ [ 'spdy/3.1', 'spdy/3.1' ], [ 'h3,spdy/3.1', 'h3,spdy/3.1' ] ]).forEach(([ k, l ]) => o.value(k, l));
			o.depends('protocol', 'tuic');

			o = s.option(form.Flag, 'hysteria2_realms', _('Realms')); o.default = '0'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_realm_url', _('Realm URL')); o.depends('hysteria2_realms', '1');
			o = s.option(form.DynamicList, 'hysteria2_realm_stun', _('Realm STUN')); o.depends('hysteria2_realms', '1');
			o = s.option(form.Flag, 'hysteria2_realm_upnp', _('Enable') + ' UPnP/NAT-PMP'); o.default = '0'; o.depends('hysteria2_realms', '1');
			o = s.option(form.ListValue, 'hysteria2_obfs_type', _('Obfs Type'));
			o.value('', _('Disable')); o.value('salamander'); o.value('gecko'); o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_obfs_password', _('Obfs Password')); o.depends('hysteria2_obfs_type', 'salamander'); o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Value, 'hysteria2_obfs_MinPacketSize', _('Gecko Packet Size (min)')); o.datatype = 'uinteger'; o.default = '512'; o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Value, 'hysteria2_obfs_MaxPacketSize', _('Gecko Packet Size (max)')); o.datatype = 'uinteger'; o.default = '1200'; o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Flag, 'hysteria2_ignore_client_bandwidth', _('Client BBR Flow Control')); o.default = '0'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_up_mbps', _('Max upload Mbps')); o.depends({ protocol: 'hysteria2', hysteria2_ignore_client_bandwidth: '0' });
			o = s.option(form.Value, 'hysteria2_down_mbps', _('Max download Mbps')); o.depends({ protocol: 'hysteria2', hysteria2_ignore_client_bandwidth: '0' });

			if (ge115) {
				o = s.option(form.Value, 'masque_path', _('MASQUE Path')); o.depends('protocol', 'masque');
				o = s.option(form.DynamicList, 'masque_address', _('MASQUE Address')); o.depends('protocol', 'masque');
				o = s.option(form.Value, 'masque_mtu', 'MTU'); o.datatype = 'uinteger'; o.default = '1280'; o.depends('protocol', 'masque');
			}
		}

		o = s.option(form.ListValue, 'd_protocol', _('Destination protocol'));
		o.value('tcp', 'TCP'); o.value('udp', 'UDP'); o.value('tcp,udp', 'TCP,UDP'); o.depends('protocol', 'direct');
		o = s.option(form.Value, 'd_address', _('Destination address')); o.depends('protocol', 'direct');
		o = s.option(form.Value, 'd_port', _('Destination port')); o.datatype = 'port'; o.depends('protocol', 'direct');

		o = s.option(form.Value, 'decryption', _('Encrypt Method')); o.default = 'none'; o.depends('protocol', 'vless');
		o = s.option(form.ListValue, 'ss_method', _('Encrypt Method')); ssMethods.forEach(m => o.value(m)); o.depends('protocol', 'shadowsocks');
		o = s.option(form.Value, 'ss_password', _('Password')); o.depends('protocol', 'shadowsocks');
		o = s.option(form.ListValue, 'flow', _('flow')); o.default = ''; o.value('', _('Disable')); o.value('xtls-rprx-vision'); o.depends({ protocol: 'vless', tls: '1' });

		o = s.option(form.Flag, 'tls', _('TLS')); o.default = '0';
		[ 'http', 'vmess', 'vless', 'trojan', 'anytls' ].forEach(p => o.depends('protocol', p));

		if (hasUtls) {
			o = s.option(form.Flag, 'reality', _('REALITY')); o.default = '0';
			[ 'http', 'vmess', 'vless', 'trojan', 'anytls' ].forEach(p => o.depends({ protocol: p, tls: '1' }));
			o = s.option(form.Value, 'reality_private_key', _('Private Key')); o.depends('reality', '1');
			o = s.option(form.Value, 'reality_shortId', _('Short Id')); o.depends('reality', '1');
			o = s.option(form.Value, 'reality_handshake_server', _('Handshake Server')); o.default = 'google.com'; o.depends('reality', '1');
			o = s.option(form.Value, 'reality_handshake_server_port', _('Handshake Server Port')); o.datatype = 'port'; o.default = '443'; o.depends('reality', '1');
		}

		o = s.option(form.ListValue, 'alpn', _('ALPN')); o.default = 'default';
		alpnList.forEach(([ k, l ]) => o.value(k, l));
		o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'hysteria');

		o = s.option(form.Flag, 'tls_use_pem', _('Use PEM'), _('Use certificate and private key PEM content.'));
		o.depends({ tls: '1', reality: '0' });
		[ 'naive', 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends('protocol', p));

		o = s.option(form.Value, 'tls_certificateFile', _('Path to the certificate file'), _('as:') + '/etc/ssl/fullchain.crt');
		o.default = '/etc/config/ssl/' + sid + '.crt';
		o.depends({ tls: '1', reality: '0', tls_use_pem: '0' });
		[ 'naive', 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends({ protocol: p, tls_use_pem: '0' }));

		o = s.option(form.Value, 'tls_keyFile', _('Path to the private key file'), _('as:') + '/etc/ssl/private.key');
		o.default = '/etc/config/ssl/' + sid + '.key';
		o.depends({ tls: '1', reality: '0', tls_use_pem: '0' });
		[ 'naive', 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends({ protocol: p, tls_use_pem: '0' }));

		o = s.option(widgets.PWTextValue, 'tls_certificate', _('TLS Certificate (PEM)'));
		o.rows = 5; o.wrap = 'off'; o.depends('tls_use_pem', '1');
		o.cfgvalue = (section) => (uci.get(cfg, section, 'tls_certificate') || '').replace(/\\n/g, '\n');
		o.write = (section, v) => uci.set(cfg, section, 'tls_certificate', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

		o = s.option(widgets.PWTextValue, 'tls_key', _('TLS Private Key (PEM)'));
		o.rows = 5; o.wrap = 'off'; o.depends('tls_use_pem', '1');
		o.cfgvalue = (section) => (uci.get(cfg, section, 'tls_key') || '').replace(/\\n/g, '\n');
		o.write = (section, v) => uci.set(cfg, section, 'tls_key', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

		o = s.option(form.Flag, 'ech', _('ECH')); o.default = '0';
		o.depends({ tls: '1', flow: '', reality: '0' });
		[ 'naive', 'hysteria', 'tuic', 'masque' ].forEach(p => o.depends('protocol', p));
		o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
		o = s.option(widgets.PWTextValue, 'ech_key', _('ECH Key'));
		o.rows = 5; o.wrap = 'off'; o.depends('ech', '1');
		o.cfgvalue = (section) => (uci.get(cfg, section, 'ech_key') || '').replace(/\\n/g, '\n');
		o.write = (section, v) => uci.set(cfg, section, 'ech_key', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

		o = s.option(form.ListValue, 'transport', _('Transport'));
		[ [ 'tcp', 'TCP' ], [ 'http', 'HTTP' ], [ 'ws', 'WebSocket' ], [ 'httpupgrade', 'HTTPUpgrade' ], [ 'quic', 'QUIC' ], [ 'grpc', 'gRPC' ] ].forEach(([ k, l ]) => o.value(k, l));
		[ 'shadowsocks', 'vmess', 'vless', 'trojan' ].forEach(p => o.depends('protocol', p));

		o = s.option(form.DynamicList, 'http_host', _('HTTP Host')); o.depends('transport', 'http');
		o = s.option(form.Value, 'http_path', _('HTTP Path')); o.depends('transport', 'http');
		o = s.option(form.Value, 'ws_host', _('WebSocket Host')); o.depends('transport', 'ws');
		o = s.option(form.Value, 'ws_path', _('WebSocket Path')); o.depends('transport', 'ws');
		o = s.option(form.Value, 'ws_earlyDataHeaderName', _('Early data header name')); o.placeholder = 'Sec-WebSocket-Protocol'; o.depends('transport', 'ws');
		o = s.option(form.Value, 'httpupgrade_host', _('HTTPUpgrade Host')); o.depends('transport', 'httpupgrade');
		o = s.option(form.Value, 'httpupgrade_path', _('HTTPUpgrade Path')); o.depends('transport', 'httpupgrade');
		o = s.option(form.Value, 'grpc_serviceName', 'ServiceName'); o.depends('transport', 'grpc');

		o = s.option(form.Flag, 'mux', _('Multiplex') + ' (Mux)'); o.rmempty = false;
		[ 'vmess', 'shadowsocks', 'trojan' ].forEach(p => o.depends('protocol', p));
		o.depends({ protocol: 'vless', flow: '' });
		o = s.option(form.Flag, 'tcpbrutal', _('TCP Brutal')); o.default = '0'; o.depends('mux', '1');
		o = s.option(form.Value, 'tcpbrutal_up_mbps', _('Max upload Mbps')); o.default = '10'; o.depends('tcpbrutal', '1');
		o = s.option(form.Value, 'tcpbrutal_down_mbps', _('Max download Mbps')); o.default = '50'; o.depends('tcpbrutal', '1');

		if (hasWg) {
			o = s.option(form.Flag, 'wireguard_system_interface', _('System interface')); o.default = '0'; o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_mtu', 'MTU'); o.default = '1408'; o.depends('protocol', 'wireguard');
			o = s.option(form.DynamicList, 'wireguard_local_address', _('Local Address')); o.depends('protocol', 'wireguard');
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
		}

		if (ge114) {
			o = s.option(form.ListValue, 'snell_version', _('Version')); o.value('5'); o.value('6'); o.depends('protocol', 'snell');
			o = s.option(form.Value, 'snell_psk', _('Pre shared key')); o.rmempty = false; o.depends('protocol', 'snell');
			o = s.option(form.ListValue, 'snell_obfs_mode', _('Obfs')); o.value('none'); o.value('http'); o.depends({ protocol: 'snell', snell_version: '5' });
			o = s.option(form.ListValue, 'snell_mode', _('Mode')); o.value('default'); o.value('unshaped'); o.value('unsafe-raw'); o.depends({ protocol: 'snell', snell_version: '6' });
		}

		o = s.option(form.Flag, 'firewall_allow', _('Firewall Allow')); o.default = '0'; o.depends('custom', '0');
		o = s.option(form.Value, 'firewall_allow_src', _('Source zone')); o.default = 'wan';
		(netInfo.firewall_zones || [ 'wan', 'lan' ]).forEach(z => o.value(z));
		o.depends({ custom: '0', firewall_allow: '1' });

		o = s.option(form.Flag, 'accept_lan', _('Accept LAN Access'), _('When selected, it can accessed lan , this will not be safe!')); o.default = '0'; o.depends('custom', '0');

		const outItems = nodesHelper.buildGroupedItems(validNodes.filter(n => n.node_type === 'normal' && n.type === 'sing-box'), {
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
		o = s.option(form.ListValue, 'loglevel', _('Log Level')); o.default = 'info';
		[ 'debug', 'info', 'warn', 'error' ].forEach(v => o.value(v)); o.depends('log', '1');
	}
});
