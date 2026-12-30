'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.rpc as pw';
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

function validateHeaders(value) {
	const text = String(value || '').trim().replace(/\r\n?/g, '\n');
	const seen = new Set();
	for (const line of text.split('\n')) {
		if (!line.trim()) continue;
		const m = line.match(/^\s*([^:]+):/);
		const key = m ? m[1].trim().toLowerCase() : '';
		if (!key || !/^[!#$%&'*+.^_`|~\w-]+$/.test(key) || seen.has(key))
			return _('Not true format, please re-enter!') + ' (' + line + ')';
		seen.add(key);
	}
	return true;
}

function validateRealmUrl(value) {
	const v = String(value || '').trim();
	if (/^realm:\/\/[^@\s]+@[^/\s]+\/.+$/i.test(v)) return true;
	return _('Invalid Realm URL.');
}

return baseclass.extend({
	typeName: 'sing-box',
	label: 'Sing-Box',

	isAvailable(env) {
		return !!(env && env.has_singbox);
	},

	build(ctx) {
		const { s, sid, env, nodeList, netInfo, previewProtocol, previewShuntGroup, onProtocolChange, onShuntGroupChange } = ctx;
		const tags = env.singbox_tags || '';
		const ver = (env.singbox_version || '').replace(/^v/, '');
		const ge114 = compareVersions(ver, '1.14.0') >= 0;
		const ge115 = compareVersions(ver, '1.15.0') >= 0;
		const hasQuic = tags.includes('with_quic');
		const hasUtls = tags.includes('with_utls');
		const hasWg = tags.includes('with_wireguard');
		const hasSsr = tags.includes('with_shadowsocksr');
		const hasGrpc = tags.includes('with_grpc');
		const hasNaive = tags.includes('with_naive_outbound');

		const ssMethods = [
			'none', 'aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305',
			'xchacha20-ietf-poly1305', '2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm',
			'2022-blake3-chacha20-poly1305'
		];
		const ssOldMethods = [
			'aes-128-ctr', 'aes-192-ctr', 'aes-256-ctr', 'aes-128-cfb', 'aes-192-cfb', 'aes-256-cfb',
			'rc4-md5', 'chacha20-ietf', 'xchacha20'
		];
		const securityList = [ 'none', 'auto', 'aes-128-gcm', 'chacha20-poly1305', 'zero' ];
		const ciphers = [
			'TLS_AES_128_GCM_SHA256', 'TLS_AES_256_GCM_SHA384', 'TLS_CHACHA20_POLY1305_SHA256',
			'TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA', 'TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA',
			'TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA', 'TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA',
			'TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256', 'TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384',
			'TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256', 'TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384',
			'TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256', 'TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256'
		];
		const alpnList = [
			[ 'default', _('Default') ], [ 'h3', 'h3' ], [ 'h2', 'h2' ], [ 'h3,h2', 'h3,h2' ],
			[ 'http/1.1', 'http/1.1' ], [ 'h2,http/1.1', 'h2,http/1.1' ], [ 'h3,h2,http/1.1', 'h3,h2,http/1.1' ]
		];
		const uaList = [
			[ '', _('default') ],
			[ 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.131 Safari/537.36', 'chrome' ],
			[ 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:90.0) Gecko/20100101 Firefox/90.0', 'firefox' ],
			[ 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.1 Safari/605.1.15', 'safari' ],
			[ 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36 Edg/91.0.864.70', 'edge' ],
			[ 'Go-http-client/1.1', 'golang' ],
			[ 'curl/7.68.0', 'curl' ]
		];

		const pOpt = s.option(form.ListValue, 'protocol', _('Protocol'));
		const protoKeys = [];
		const addProto = (k, l) => { pOpt.value(k, l); protoKeys.push(k); };
		addProto('socks', 'Socks');
		addProto('http', 'HTTP');
		addProto('shadowsocks', 'Shadowsocks');
		if (hasSsr) addProto('shadowsocksr', 'ShadowsocksR');
		addProto('vmess', 'Vmess');
		addProto('trojan', 'Trojan');
		if (hasWg) addProto('wireguard', 'WireGuard');
		if (hasQuic) addProto('hysteria', 'Hysteria');
		addProto('vless', 'VLESS');
		if (hasQuic) { addProto('tuic', 'TUIC'); addProto('hysteria2', 'Hysteria2'); }
		addProto('anytls', 'AnyTLS');
		addProto('ssh', 'SSH');
		if (hasNaive) addProto('naive', 'NaïveProxy');
		if (ge114) addProto('snell', 'Snell');
		if (ge115 && hasQuic) addProto('masque', 'MASQUE');
		addProto('_urltest', _('URLTest'));
		addProto('_shunt', _('Shunt'));
		addProto('_iface', _('Custom Interface'));

		let protoVal = previewProtocol || uci.get('passwall2', sid, 'protocol') || protoKeys[0];
		if (!protoKeys.includes(protoVal)) protoVal = protoKeys[0];
		pOpt.cfgvalue = () => protoVal;
		if (previewProtocol || !uci.get('passwall2', sid, 'protocol')) pOpt.forcewrite = true;
		pOpt.onchange = (ev, section, v) => {
			if ((v && v.startsWith('_')) || (protoVal && protoVal.startsWith('_'))) {
				if (onProtocolChange) onProtocolChange(v);
			}
		};

		const normalNodes = (nodeList.normal_list || []);
		const socksNodes = (nodeList.socks_list || []);
		const urltestNodes = (nodeList.urltest_list || []);
		const balancingNodes = (nodeList.balancing_list || []);
		const normalIds = {};
		normalNodes.forEach(n => { normalIds[n.id] = true; });
		const groups = nodesHelper.getAllGroups(sid);

		if (protoVal === '_urltest') {
			let o = s.option(form.ListValue, 'node_add_mode', _('Node Addition Method'));
			o.default = 'manual';
			o.value('manual', _('Manual'));
			o.value('batch', _('Batch'));

			const um = s.option(widgets.PWNodeMultiValue, 'urltest_node', _('URLTest node list'),
				_("List of nodes to test, <a target='_blank' href='https://sing-box.sagernet.org/configuration/outbound/urltest'>document</a>"));
			um.setItems(nodesHelper.buildGroupedItems(normalNodes.concat(socksNodes)));
			um.depends('node_add_mode', 'manual');

			o = s.option(form.MultiValue, 'node_group', _('Select Group'));
			o.widget = 'checkbox';
			o.depends('node_add_mode', 'batch');
			o.value('default', _('default'));
			groups.forEach(g => o.value(encodeURIComponent(g), g));

			o = s.option(form.Value, 'node_match_rule', _('Node Matching Rules'),
				_('Example: <code>^A && B && !C && D$</code><br>Conditions are joined by <code>&&</code> (AND). Multiple groups can be separated by <code>||</code> (OR).'));
			o.depends('node_add_mode', 'batch');

			o = s.option(form.Value, 'urltest_url', _('Probe URL'), _('The URL used to detect the connection status.'));
			nodesHelper.getProbeUrls().forEach(([ k, l ]) => o.value(k, l));
			o.default = 'https://www.google.com/generate_204';

			o = s.option(form.Value, 'urltest_interval', _('Test interval'), _('The time format is numbers + units, such as 10s, 2h45m.'));
			o.default = '3m'; o.placeholder = '3m';

			o = s.option(form.Value, 'urltest_tolerance', _('Test tolerance'), _('The test tolerance in milliseconds.'));
			o.datatype = 'uinteger'; o.default = '50'; o.placeholder = '50';

			o = s.option(form.Value, 'urltest_idle_timeout', _('Idle timeout'));
			o.default = '30m'; o.placeholder = '30m';

			o = s.option(form.Flag, 'urltest_interrupt_exist_connections', _('Interrupt existing connections'),
				_('Interrupt existing connections when the selected outbound has changed.'));
			o.default = '0';
		} else if (protoVal === '_iface') {
			const o = s.option(form.Value, 'iface', _('Interface'));
			(netInfo.devices || []).forEach(d => o.value(d.name, d.label));
		} else if (protoVal === '_shunt') {
			widgets.buildShuntOptions({
				s,
				nodeId: sid,
				shuntGroup: previewShuntGroup !== null && previewShuntGroup !== undefined ? previewShuntGroup : undefined,
				env,
				nodesList: nodeList,
				normalIds,
				onGroupChange: onShuntGroupChange
			});
			return;
		} else {
			// Normal single node options
			const addrOpt = s.option(form.Value, 'address', _('Address (Support Domain Name)'));
			const portOpt = s.option(form.Value, 'port', _('Port'));
			portOpt.datatype = 'port';

			let o = s.option(form.Value, 'uuid', _('ID'));
			o.password = true;
			[ 'vmess', 'vless', 'tuic' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'username', _('Username'));
			[ 'http', 'socks', 'ssh', 'naive', 'masque' ].forEach(p => o.depends('protocol', p));

			const pwOpt = s.option(form.Value, 'password', _('Password'));
			pwOpt.password = true;
			[ 'http', 'socks', 'shadowsocks', 'shadowsocksr', 'trojan', 'tuic', 'anytls', 'ssh', 'naive', 'masque' ].forEach(p => pwOpt.depends('protocol', p));
			if (ge114) pwOpt.depends('protocol', 'snell');

			// MASQUE
			o = s.option(form.Value, 'masque_path', _('MASQUE Path'));
			o.depends('protocol', 'masque');

			o = s.option(widgets.PWTextValue, 'masque_headers', _('Custom HTTP Headers'));
			o.rows = 5; o.wrap = 'off'; o.depends('protocol', 'masque');
			o.cfgvalue = (section) => (uci.get('passwall2', section, 'masque_headers') || '').replace(/\\n/g, '\n');
			o.validate = (section, v) => validateHeaders(v);
			o.write = (section, v) => uci.set('passwall2', section, 'masque_headers', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n/g, '\\n'));

			// Snell
			if (ge114) {
				o = s.option(form.Value, 'snell_psk', _('Pre shared key'));
				o.rmempty = false; o.depends('protocol', 'snell');
				o = s.option(form.ListValue, 'snell_version', _('Version'));
				o.value('4'); o.value('6'); o.depends('protocol', 'snell');
				o = s.option(form.Flag, 'snell_reuse', _('reuse'));
				o.depends('protocol', 'snell');
				o = s.option(form.ListValue, 'snell_network', _('Transport'));
				o.value('', 'TCP UDP'); o.value('tcp', 'TCP'); o.value('udp', 'UDP');
				o.depends('protocol', 'snell');
				o = s.option(form.ListValue, 'snell_obfs_mode', _('Camouflage Type'));
				o.value('none'); o.value('http');
				o.depends({ protocol: 'snell', snell_version: '4' });
				o = s.option(form.Value, 'snell_obfs_host', _('HTTP Host'));
				o.depends({ protocol: 'snell', snell_version: '4', snell_obfs_mode: 'http' });
				o = s.option(form.ListValue, 'snell_mode', _('Mode'));
				o.value('default'); o.value('unshaped'); o.value('unsafe-raw');
				o.depends({ protocol: 'snell', snell_version: '6' });
			}

			o = s.option(form.ListValue, 'security', _('Encrypt Method'));
			securityList.forEach(v => o.value(v));
			o.depends('protocol', 'vmess');

			o = s.option(form.ListValue, 'ss_method', _('Encrypt Method'));
			ssMethods.concat(ssOldMethods).forEach(v => o.value(v));
			o.depends('protocol', 'shadowsocks');

			if (hasSsr) {
				o = s.option(form.ListValue, 'ssr_method', _('Encrypt Method'));
				ssOldMethods.forEach(v => o.value(v));
				o.depends('protocol', 'shadowsocksr');
				o = s.option(form.ListValue, 'ssr_protocol', _('Protocol'));
				[ 'origin', 'verify_simple', 'verify_deflate', 'verify_sha1', 'auth_simple', 'auth_sha1', 'auth_sha1_v2', 'auth_sha1_v4', 'auth_aes128_md5', 'auth_aes128_sha1', 'auth_chain_a', 'auth_chain_b', 'auth_chain_c', 'auth_chain_d', 'auth_chain_e', 'auth_chain_f' ].forEach(v => o.value(v));
				o.depends('protocol', 'shadowsocksr');
				o = s.option(form.Value, 'ssr_protocol_param', _('Protocol_param'));
				o.depends('protocol', 'shadowsocksr');
				o = s.option(form.ListValue, 'ssr_obfs', _('Obfs'));
				[ 'plain', 'http_simple', 'http_post', 'random_head', 'tls_simple', 'tls1.0_session_auth', 'tls1.2_ticket_auth' ].forEach(v => o.value(v));
				o.depends('protocol', 'shadowsocksr');
				o = s.option(form.Value, 'ssr_obfs_param', _('Obfs_param'));
				o.depends('protocol', 'shadowsocksr');
			}

			o = s.option(form.Flag, 'uot', _('UDP over TCP'));
			[ 'socks', 'shadowsocks', 'naive' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'alter_id', 'Alter ID');
			o.datatype = 'uinteger'; o.default = '0'; o.depends('protocol', 'vmess');

			o = s.option(form.Flag, 'global_padding', 'global_padding', _('Protocol parameter. Will waste traffic randomly if enabled.'));
			o.default = '0'; o.depends('protocol', 'vmess');

			o = s.option(form.Flag, 'authenticated_length', 'authenticated_length', _('Protocol parameter. Enable length block encryption.'));
			o.default = '0'; o.depends('protocol', 'vmess');

			o = s.option(form.ListValue, 'flow', _('flow'));
			o.default = ''; o.value('', _('Disable')); o.value('xtls-rprx-vision');
			o.depends({ protocol: 'vless', tls: '1' });

			if (hasQuic) {
				// Hysteria
				o = s.option(form.Value, 'hysteria_hop', _('Port hopping range'), _('Format as 1000:2000 or 1000-2000 Multiple groups are separated by commas (,).'));
				o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_hop_interval', _('Hop Interval(second)'), _('Example:') + '30 (≥5)');
				o.datatype = 'uinteger'; o.default = '30'; o.placeholder = '30'; o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_obfs', _('Obfs Password')); o.depends('protocol', 'hysteria');
				o = s.option(form.ListValue, 'hysteria_auth_type', _('Auth Type'));
				o.value('disable', _('Disable')); o.value('string', _('STRING')); o.value('base64', _('BASE64')); o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_auth_password', _('Auth Password')); o.password = true;
				o.depends({ protocol: 'hysteria', hysteria_auth_type: 'string' });
				o.depends({ protocol: 'hysteria', hysteria_auth_type: 'base64' });
				o = s.option(form.Value, 'hysteria_up_mbps', _('Max upload Mbps')); o.default = '10'; o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_down_mbps', _('Max download Mbps')); o.default = '50'; o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_recv_window_conn', _('QUIC stream receive window')); o.depends('protocol', 'hysteria');
				o = s.option(form.Value, 'hysteria_recv_window', _('QUIC connection receive window')); o.depends('protocol', 'hysteria');
				o = s.option(form.Flag, 'hysteria_disable_mtu_discovery', _('Disable MTU detection')); o.depends('protocol', 'hysteria');

				// TUIC
				o = s.option(form.ListValue, 'tuic_congestion_control', _('Congestion control algorithm'));
				o.default = 'cubic'; o.value('bbr', _('BBR')); o.value('cubic', _('CUBIC')); o.value('new_reno', _('New Reno')); o.depends('protocol', 'tuic');
				o = s.option(form.ListValue, 'tuic_udp_relay_mode', _('UDP relay mode'));
				o.default = 'native'; o.value('native', _('native')); o.value('quic', _('QUIC')); o.depends('protocol', 'tuic');
				o = s.option(form.Flag, 'tuic_zero_rtt_handshake', _('Enable 0-RTT QUIC handshake')); o.default = '0'; o.depends('protocol', 'tuic');
				o = s.option(form.Value, 'tuic_heartbeat', _('Heartbeat interval(second)')); o.datatype = 'uinteger'; o.default = '3'; o.depends('protocol', 'tuic');
				o = s.option(form.ListValue, 'tuic_alpn', _('QUIC TLS ALPN'));
				o.default = 'default';
				alpnList.concat([ [ 'spdy/3.1', 'spdy/3.1' ], [ 'h3,spdy/3.1', 'h3,spdy/3.1' ] ]).forEach(([ k, l ]) => o.value(k, l));
				o.depends('protocol', 'tuic');

				// Hysteria2
				o = s.option(form.Value, 'hysteria2_hop', _('Port hopping range'), _('Format as 1000:2000 or 1000-2000 Multiple groups are separated by commas (,).'));
				o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
				o = s.option(form.Value, 'hysteria2_hop_interval', _('Hop Interval(second)'), _('Supports a fixed value or a random range (e.g., 30, 5-30), minimum 5.'));
				o.datatype = 'or(uinteger,portrange)'; o.default = '30'; o.placeholder = '30'; o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
				if (ge114) {
					o = s.option(form.Flag, 'hysteria2_realms', _('Realms')); o.default = '0'; o.depends('protocol', 'hysteria2');
					o = s.option(form.Value, 'hysteria2_realm_url', _('Realm URL'), _('Example:') + 'realm://public@realm.hy2.io/your-realm-name');
					o.depends('hysteria2_realms', '1'); o.validate = (section, v) => validateRealmUrl(v);
					o = s.option(form.DynamicList, 'hysteria2_realm_stun', _('Realm STUN'));
					o.default = [ 'stun.sip.us:3478', 'stun.nextcloud.com:3478', 'global.stun.twilio.com:3478' ];
					o.depends('hysteria2_realms', '1');
					o = s.option(form.Flag, 'hysteria2_realm_upnp', _('Enable') + ' UPnP/NAT-PMP'); o.default = '0'; o.depends('hysteria2_realms', '1');
				}
				o = s.option(form.Value, 'hysteria2_auth_password', _('Auth Password')); o.password = true; o.depends('protocol', 'hysteria2');
				o = s.option(form.ListValue, 'hysteria2_obfs_type', _('Obfs Type'));
				o.value('', _('Disable')); o.value('salamander'); o.value('gecko'); o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_obfs_password', _('Obfs Password'));
				o.depends('hysteria2_obfs_type', 'salamander'); o.depends('hysteria2_obfs_type', 'gecko');
				o = s.option(form.Value, 'hysteria2_obfs_MinPacketSize', _('Gecko Packet Size (min)'));
				o.datatype = 'uinteger'; o.default = '512'; o.placeholder = '512'; o.depends('hysteria2_obfs_type', 'gecko');
				o = s.option(form.Value, 'hysteria2_obfs_MaxPacketSize', _('Gecko Packet Size (max)'));
				o.datatype = 'uinteger'; o.default = '1200'; o.placeholder = '1200'; o.depends('hysteria2_obfs_type', 'gecko');
				o = s.option(form.Value, 'hysteria2_up_mbps', _('Max upload Mbps')); o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_down_mbps', _('Max download Mbps')); o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_stream_recv_win', _('QUIC stream receive window') + ' (MB)'); o.datatype = 'range(1,1000)'; o.placeholder = '8'; o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_conn_recv_win', _('QUIC connection receive window') + ' (MB)'); o.datatype = 'range(1,1000)'; o.placeholder = '20'; o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_idle_timeout', _('Idle Timeout'), _('Units:seconds') + ' (4~120)'); o.datatype = 'range(4,120)'; o.depends('protocol', 'hysteria2');
				o = s.option(form.Value, 'hysteria2_keep_alive_period', _('QUIC KeepAlive interval'), _('Units:seconds') + ' (2~60)'); o.datatype = 'range(2,60)'; o.depends('protocol', 'hysteria2');
				o = s.option(form.Flag, 'hysteria2_disable_mtu_discovery', _('Disable MTU detection')); o.default = '0'; o.depends('protocol', 'hysteria2');
			}

			// SSH
			o = s.option(widgets.PWTextValue, 'ssh_priv_key', _('Private Key'));
			o.rows = 5; o.wrap = 'off'; o.depends('protocol', 'ssh');
			o = s.option(form.Value, 'ssh_priv_key_pp', _('Private Key Passphrase')); o.password = true; o.depends('protocol', 'ssh');
			o = s.option(form.DynamicList, 'ssh_host_key', _('Host Key'), _('Accept any if empty.')); o.depends('protocol', 'ssh');
			o = s.option(form.DynamicList, 'ssh_host_key_algo', _('Host Key Algorithms')); o.depends('protocol', 'ssh');
			o = s.option(form.Value, 'ssh_client_version', _('Client Version'), _('Random version will be used if empty.')); o.depends('protocol', 'ssh');

			// Naive
			o = s.option(form.Value, 'naive_insecure_concurrency', _('Concurrent Tunnels'));
			o.datatype = 'uinteger'; o.default = '0'; o.placeholder = '0'; o.depends('protocol', 'naive');
			o = s.option(form.Flag, 'naive_quic', _('QUIC')); o.default = '0'; o.depends('protocol', 'naive');
			o = s.option(form.ListValue, 'naive_congestion_control', _('Congestion control algorithm'));
			o.default = 'bbr'; o.value('bbr', _('BBR')); o.value('bbr2', _('BBRv2')); o.value('cubic', _('CUBIC')); o.value('reno', _('New Reno'));
			o.depends('naive_quic', '1');

			// TLS
			o = s.option(form.Flag, 'tls', _('TLS')); o.default = '0';
			[ 'vmess', 'vless', 'http', 'trojan', 'shadowsocks', 'anytls' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.ListValue, 'alpn', _('ALPN')); o.default = 'default';
			alpnList.forEach(([ k, l ]) => o.value(k, l));
			o.depends('tls', '1'); o.depends('protocol', 'hysteria');

			o = s.option(form.Flag, 'tls_disable_sni', _('Disable SNI'), _('Do not send server name in ClientHello.')); o.default = '0';
			o.depends('tls', '1'); [ 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'tls_serverName', 'SNI ' + _('Domain'));
			o.depends('tls', '1'); [ 'hysteria', 'tuic', 'hysteria2', 'naive', 'masque' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Flag, 'tls_allowInsecure', _('allowInsecure'), _('Whether unsafe connections are allowed. When checked, Certificate validation will be skipped.')); o.default = '0';
			o.depends('tls', '1'); [ 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'tls_pinSHA256', _('TLS Chain Fingerprint (SHA256)'));
			o.depends('tls', '1'); [ 'hysteria', 'tuic', 'hysteria2', 'masque' ].forEach(p => o.depends('protocol', p));
			o.description = E('span', {}, [
				_('Once set, connects only when the server’s chain fingerprint matches.') + ' ',
				E('a', {
					href: '#',
					click(ev) {
						ev.preventDefault();
						const el = ev.currentTarget;
						el.style.color = '#fb6340';
						pw.fetchCertSha256(sid).then(res => {
							el.style.color = '';
							if (res && res.code === 1 && res.data) {
								const inp = document.getElementById('cbid.passwall2.' + sid + '.tls_pinSHA256');
								if (inp) inp.value = res.data;
							} else {
								alert(_('Fetch Failed') + ' !');
							}
						});
					}
				}, '→ ' + _('Fetch Manually'))
			]);

			o = s.option(form.Flag, 'tls_certificate', _('TLS Certificate (PEM)')); o.default = '0';
			o.depends({ tls: '1', reality: '0' }); [ 'hysteria', 'tuic', 'hysteria2', 'naive', 'masque' ].forEach(p => o.depends('protocol', p));
			o = s.option(widgets.PWTextValue, 'tls_certificate_pem', ' ', _('Full certificate (chain), PEM format.'));
			o.rows = 5; o.wrap = 'off'; o.depends('tls_certificate', '1');
			o.cfgvalue = (section) => (uci.get('passwall2', section, 'tls_certificate_pem') || '').replace(/\\n/g, '\n');
			o.write = (section, v) => uci.set('passwall2', section, 'tls_certificate_pem', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

			o = s.option(form.DynamicList, 'cipherSuites', _('Cipher Suites'));
			ciphers.forEach(c => o.value(c));
			o.depends('tls', '1'); o.depends('protocol', 'masque');

			o = s.option(form.Flag, 'ech', _('ECH')); o.default = '0';
			o.depends({ tls: '1', flow: '', reality: '0' });
			[ 'tuic', 'hysteria', 'naive', 'masque' ].forEach(p => o.depends('protocol', p));
			o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
			o = s.option(widgets.PWTextValue, 'ech_config', _('ECH Config'));
			o.rows = 5; o.wrap = 'off'; o.depends('ech', '1');
			o.cfgvalue = (section) => (uci.get('passwall2', section, 'ech_config') || '').replace(/\\n/g, '\n');
			o.write = (section, v) => uci.set('passwall2', section, 'ech_config', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));
			o = s.option(form.Value, 'ech_query_server_name', _('ECH Query Domain')); o.depends('ech', '1');

			if (hasUtls) {
				o = s.option(form.Flag, 'utls', _('uTLS')); o.default = '0'; o.depends('tls', '1');
				o = s.option(form.ListValue, 'fingerprint', _('Finger Print'));
				[ 'chrome', 'firefox', 'edge', 'safari', '360', 'qq', 'ios', 'android', 'random', 'randomized' ].forEach(f => o.value(f));
				o.default = 'chrome'; o.depends('utls', '1');

				o = s.option(form.Flag, 'reality', _('REALITY')); o.default = '0';
				[ 'vless', 'vmess', 'shadowsocks', 'socks', 'trojan', 'anytls', 'http' ].forEach(p => o.depends({ protocol: p, tls: '1' }));
				o = s.option(form.Value, 'reality_publicKey', _('Public Key')); o.depends('reality', '1');
				o = s.option(form.Value, 'reality_shortId', _('Short Id')); o.depends('reality', '1');
			}

			o = s.option(form.Flag, 'anytls_disable_reuse', _('Disable TLS Reuse')); o.default = '0'; o.depends('protocol', 'anytls');

			// Transport
			o = s.option(form.ListValue, 'transport', _('Transport'));
			o.value('tcp', 'TCP'); o.value('http', 'HTTP'); o.value('ws', 'WebSocket'); o.value('httpupgrade', 'HTTPUpgrade');
			if (hasQuic) o.value('quic', 'QUIC');
			o.value('grpc', hasGrpc ? 'gRPC' : 'gRPC-lite');
			[ 'vmess', 'vless', 'socks', 'shadowsocks', 'trojan' ].forEach(p => o.depends('protocol', p));

			if (hasWg) {
				o = s.option(form.Value, 'wireguard_public_key', _('Public Key')); o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_secret_key', _('Private Key')); o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_preSharedKey', _('Pre shared key')); o.depends('protocol', 'wireguard');
				o = s.option(form.DynamicList, 'wireguard_local_address', _('Local Address')); o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_mtu', _('MTU')); o.default = '1420'; o.depends('protocol', 'wireguard');
				o = s.option(form.Flag, 'wireguard_system_interface', _('System interface')); o.default = '0'; o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_interface_name', _('System interface name')); o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_reserved', _('Reserved'), _('Decimal numbers separated by "," or Base64-encoded strings.')); o.depends('protocol', 'wireguard');
				o = s.option(form.Value, 'wireguard_keepAlive', _('Keep Alive')); o.default = '0'; o.depends('protocol', 'wireguard');
			}

			o = s.option(form.ListValue, 'tcp_guise', _('Camouflage Type'));
			o.value('none', 'none'); o.value('http', 'http'); o.depends('transport', 'tcp');
			o = s.option(form.DynamicList, 'tcp_guise_http_host', _('HTTP Host')); o.depends('tcp_guise', 'http');
			o = s.option(form.DynamicList, 'tcp_guise_http_path', _('HTTP Path')); o.placeholder = '/'; o.depends('tcp_guise', 'http');

			o = s.option(form.DynamicList, 'http_host', _('HTTP Host')); o.depends('transport', 'http');
			o = s.option(form.Value, 'http_path', _('HTTP Path')); o.placeholder = '/'; o.depends('transport', 'http');
			o = s.option(form.Flag, 'http_h2_health_check', _('Health check')); o.depends({ tls: '1', transport: 'http' });
			o = s.option(form.Value, 'http_h2_read_idle_timeout', _('Idle timeout')); o.default = '15'; o.depends('http_h2_health_check', '1');
			o = s.option(form.Value, 'http_h2_health_check_timeout', _('Health check timeout')); o.default = '15'; o.depends('http_h2_health_check', '1');

			o = s.option(form.Value, 'ws_host', _('WebSocket Host')); o.depends('transport', 'ws');
			o = s.option(form.Value, 'ws_path', _('WebSocket Path')); o.placeholder = '/'; o.depends('transport', 'ws');

			o = s.option(form.Value, 'httpupgrade_host', _('HTTPUpgrade Host')); o.depends('transport', 'httpupgrade');
			o = s.option(form.Value, 'httpupgrade_path', _('HTTPUpgrade Path')); o.placeholder = '/'; o.depends('transport', 'httpupgrade');

			o = s.option(form.Value, 'grpc_serviceName', 'ServiceName'); o.depends('transport', 'grpc');
			o = s.option(form.Flag, 'grpc_health_check', _('Health check')); o.depends('transport', 'grpc');
			o = s.option(form.Value, 'grpc_idle_timeout', _('Idle timeout')); o.default = '15'; o.depends('grpc_health_check', '1');
			o = s.option(form.Value, 'grpc_health_check_timeout', _('Health check timeout')); o.default = '15'; o.depends('grpc_health_check', '1');
			o = s.option(form.Flag, 'grpc_permit_without_stream', _('Permit without stream')); o.default = '0'; o.depends('grpc_health_check', '1');

			o = s.option(form.Value, 'user_agent', _('User-Agent')); o.default = '';
			uaList.forEach(([ k, l ]) => o.value(k, l));
			o.depends('tcp_guise', 'http');
			[ 'http', 'ws', 'httpupgrade' ].forEach(t => o.depends('transport', t));
			o.depends('protocol', 'naive'); o.depends('protocol', 'masque');

			// Mux & TCP Brutal
			o = s.option(form.Flag, 'mux', _('Multiplex') + ' (Mux)'); o.rmempty = false;
			o.depends('protocol', 'vmess'); o.depends({ protocol: 'vless', flow: '' });
			o.depends({ protocol: 'shadowsocks', uot: '' }); o.depends('protocol', 'trojan');
			o = s.option(form.ListValue, 'mux_type', _('Mux protocol'));
			[ 'smux', 'yamux', 'h2mux' ].forEach(v => o.value(v)); o.depends('mux', '1');
			o = s.option(form.Value, 'mux_concurrency', _('Mux concurrency')); o.default = '4'; o.depends({ mux: '1', tcpbrutal: '0' });
			o = s.option(form.Flag, 'mux_padding', _('Padding')); o.default = '0'; o.depends('mux', '1');
			o = s.option(form.Flag, 'tcpbrutal', _('TCP Brutal')); o.default = '0'; o.depends('mux', '1');
			o = s.option(form.Value, 'tcpbrutal_up_mbps', _('Max upload Mbps')); o.default = '10'; o.depends('tcpbrutal', '1');
			o = s.option(form.Value, 'tcpbrutal_down_mbps', _('Max download Mbps')); o.default = '50'; o.depends('tcpbrutal', '1');

			// ShadowTLS
			o = s.option(form.Flag, 'shadowtls', 'ShadowTLS'); o.default = '0';
			o.depends({ protocol: 'vmess', tls: '0' }); o.depends({ protocol: 'shadowsocks', tls: '0' });
			o = s.option(form.ListValue, 'shadowtls_version', 'ShadowTLS ' + _('Version')); o.default = '1';
			o.value('1', 'ShadowTLS v1'); o.value('2', 'ShadowTLS v2'); o.value('3', 'ShadowTLS v3');
			o.depends('shadowtls', '1');
			o = s.option(form.Value, 'shadowtls_password', 'ShadowTLS ' + _('Password')); o.password = true;
			o.depends({ shadowtls: '1', shadowtls_version: '2' }); o.depends({ shadowtls: '1', shadowtls_version: '3' });
			o = s.option(form.Value, 'shadowtls_serverName', 'ShadowTLS ' + _('Domain')); o.depends('shadowtls', '1');
			if (hasUtls) {
				o = s.option(form.Flag, 'shadowtls_utls', 'ShadowTLS ' + _('uTLS')); o.default = '0'; o.depends('shadowtls', '1');
				o = s.option(form.ListValue, 'shadowtls_fingerprint', 'ShadowTLS ' + _('Finger Print'));
				[ 'chrome', 'firefox', 'edge', 'safari', 'qq', 'ios', 'random' ].forEach(f => o.value(f));
				o.default = 'chrome'; o.depends({ shadowtls: '1', shadowtls_utls: '1' });
			}

			// SIP003 plugin
			o = s.option(form.Flag, 'plugin_enabled', _('plugin')); o.default = '0'; o.depends('protocol', 'shadowsocks');
			o = s.option(form.ListValue, 'plugin', 'SIP003 ' + _('plugin')); o.default = 'obfs-local';
			o.value('obfs-local'); o.value('v2ray-plugin'); o.depends('plugin_enabled', '1');
			o = s.option(form.Value, 'plugin_opts', _('opts')); o.depends('plugin_enabled', '1');

			// DNS resolver & domain strategy
			const drOpt = s.option(form.ListValue, 'domain_resolver', _('Domain DNS Resolve'), _('If the node address is a domain name, this DNS will be used for resolution.'));
			drOpt.value('', _('Auto')); drOpt.value('tcp', 'TCP'); drOpt.value('udp', 'UDP'); drOpt.value('https', 'HTTPS');
			o = s.option(form.Value, 'domain_resolver_dns', 'DNS'); o.datatype = 'or(ipaddr,ipaddrport)';
			o.value('114.114.114.114'); o.value('223.5.5.5:53'); o.default = '114.114.114.114';
			o.depends('domain_resolver', 'tcp'); o.depends('domain_resolver', 'udp');
			o = s.option(form.Value, 'domain_resolver_dns_https', 'DNS');
			o.value('https://120.53.53.53/dns-query', 'DNSPod'); o.value('https://223.5.5.5/dns-query', 'AliDNS'); o.default = 'https://120.53.53.53/dns-query';
			o.depends('domain_resolver', 'https');

			const dsOpt = s.option(form.ListValue, 'domain_strategy', _('Domain Strategy'));
			dsOpt.default = '';
			dsOpt.value('', _('Auto')); dsOpt.value('prefer_ipv4', _('Prefer IPv4'));
			dsOpt.value('prefer_ipv6', _('Prefer IPv6')); dsOpt.value('ipv4_only', _('IPv4 Only')); dsOpt.value('ipv6_only', _('IPv6 Only'));

			protoKeys.filter(k => !k.startsWith('_')).forEach(p => {
				const cond = p === 'hysteria2' && ge114 ? { protocol: p, hysteria2_realms: '0' } : { protocol: p };
				addrOpt.depends(cond);
				portOpt.depends(cond);
				drOpt.depends(cond);
				dsOpt.depends(cond);
			});
		}

		// Chain proxy
		const cp = s.option(form.ListValue, 'chain_proxy', _('Chain Proxy'));
		cp.value('', _('Close(Not use)'));
		if (protoVal !== '_iface' && protoVal !== '_urltest') {
			cp.value('1', _('Preproxy Node'));
			cp.value('3', _('Outbound Interface'));
		}
		cp.value('2', _('Landing Node'));

		const preItems = nodesHelper.buildGroupedItems(
			normalNodes.concat(socksNodes, urltestNodes, balancingNodes),
			{ filter: n => n.id !== sid }
		);
		const landItems = nodesHelper.buildGroupedItems(normalNodes, { filter: n => n.id !== sid });

		const oPre = s.option(widgets.PWNodeListValue, 'preproxy_node', _('Preproxy Node'), _('Only support a layer of proxy.'));
		oPre.setItems(preItems);
		oPre.depends({ chain_proxy: '1', hysteria2_realms: '0' });
		oPre.depends({ chain_proxy: '1' });

		const oIface = s.option(form.Value, 'outbound_iface', _('Outbound Interface'));
		oIface.depends('chain_proxy', '3');
		oIface.value('', _('All'));
		(netInfo.devices || []).forEach(d => oIface.value(d.name, d.label));

		const oLand = s.option(widgets.PWNodeListValue, 'to_node', _('Landing Node'), _('Only support a layer of proxy.'));
		oLand.setItems(landItems);
		oLand.depends('chain_proxy', '2');
	}
});
