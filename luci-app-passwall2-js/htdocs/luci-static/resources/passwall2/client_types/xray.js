'use strict';
'require baseclass';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

function validateXrayHeaders(value) {
	const text = String(value || '').trim().replace(/\r\n?/g, '\n');
	const seen = new Set();
	for (const line of text.split('\n')) {
		if (!line.trim()) continue;
		const m = line.match(/^\s*([^:]+):/);
		const key = m ? m[1].trim().toLowerCase() : '';
		if (!key || !/^[!#$%&'*+.^_`|~\w-]+$/.test(key) || seen.has(key) || key === 'host' || key === 'capsule-protocol')
			return _('Not true format, please re-enter!') + ' (' + line + ')';
		seen.add(key);
	}
	return true;
}

function isXrayCustomConfig(str) {
	try {
		const obj = JSON.parse(str);
		if (!obj || typeof obj !== 'object' || !Array.isArray(obj.outbounds) || !obj.outbounds.length || !Array.isArray(obj.inbounds))
			return false;
		if (obj.api || obj.metrics || obj.reverse || obj.services) return false;
		const socks = obj.inbounds.filter(i => i && i.protocol === 'socks').length;
		const http = obj.inbounds.filter(i => i && i.protocol === 'http').length;
		return socks === 1 && http <= 1 && obj.inbounds.every(i => i && (i.protocol === 'socks' || i.protocol === 'http'));
	} catch (e) {
		return false;
	}
}

return baseclass.extend({
	typeName: 'Xray',
	label: 'Xray',

	isAvailable(env) {
		return !!(env && env.has_xray);
	},

	build(ctx) {
		const { s, sid, env, nodeList, netInfo, previewProtocol, previewShuntGroup, onProtocolChange, onShuntGroupChange } = ctx;
		const ssMethods = [
			'aes-128-gcm', 'aes-256-gcm', 'chacha20-poly1305', 'chacha20-ietf-poly1305',
			'xchacha20-poly1305', 'xchacha20-ietf-poly1305',
			'2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm', '2022-blake3-chacha20-poly1305'
		];
		const headerTypes = [ 'none', 'srtp', 'utp', 'wechat-video', 'dtls', 'wireguard', 'dns' ];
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
		addProto('vmess', _('Vmess'));
		addProto('vless', 'VLESS');
		addProto('http', 'HTTP');
		addProto('socks', 'Socks');
		addProto('shadowsocks', 'Shadowsocks');
		addProto('trojan', 'Trojan');
		addProto('wireguard', 'WireGuard');
		addProto('hysteria2', 'Hysteria2');
		addProto('masque', 'MASQUE');
		addProto('_balancing', _('Balancing'));
		addProto('_shunt', _('Shunt'));
		addProto('_iface', _('Custom Interface'));
		addProto('_custom', 'Xray JSON');

		let protoVal = previewProtocol || uci.get('passwall2', sid, 'protocol') || protoKeys[0];
		if (!protoKeys.includes(protoVal)) protoVal = protoKeys[0];
		pOpt.cfgvalue = () => protoVal;
		if (previewProtocol || !uci.get('passwall2', sid, 'protocol')) pOpt.forcewrite = true;
		pOpt.onchange = (ev, section, v) => {
			if ((v && v.startsWith('_')) || (protoVal && protoVal.startsWith('_'))) {
				if (onProtocolChange) onProtocolChange(v);
			}
		};

		if (protoVal === '_custom') {
			const c = s.option(widgets.PWTextValue, 'custom_config', 'Xray JSON');
			c.rows = 20; c.wrap = 'off'; c.rmempty = false;
			c.validate = (section, v) => isXrayCustomConfig(v) ? true : _('Xray JSON must contain outbounds and a SOCKS inbound.');
			return;
		}

		const normalNodes = (nodeList.normal_list || []);
		const socksNodes = (nodeList.socks_list || []);
		const urltestNodes = (nodeList.urltest_list || []);
		const balancingNodes = (nodeList.balancing_list || []);
		const normalIds = {};
		normalNodes.forEach(n => { normalIds[n.id] = true; });
		const groups = nodesHelper.getAllGroups(sid);

		if (protoVal === '_balancing') {
			let o = s.option(form.ListValue, 'node_add_mode', _('Node Addition Method'));
			o.default = 'manual'; o.value('manual', _('Manual')); o.value('batch', _('Batch'));

			const bm = s.option(widgets.PWNodeMultiValue, 'balancing_node', _('Load balancing node list'),
				_("Load balancing node list, <a target='_blank' href='https://xtls.github.io/config/routing.html#balancerobject'>document</a>"));
			bm.setItems(nodesHelper.buildGroupedItems(normalNodes.concat(socksNodes)));
			bm.depends('node_add_mode', 'manual');

			o = s.option(form.MultiValue, 'node_group', _('Select Group'));
			o.widget = 'checkbox'; o.depends('node_add_mode', 'batch');
			o.value('default', _('default'));
			groups.forEach(g => o.value(encodeURIComponent(g), g));

			o = s.option(form.Value, 'node_match_rule', _('Node Matching Rules'),
				_('Example: <code>^A && B && !C && D$</code><br>Conditions are joined by <code>&&</code> (AND). Multiple groups can be separated by <code>||</code> (OR).'));
			o.depends('node_add_mode', 'batch');

			o = s.option(form.ListValue, 'balancingStrategy', _('Balancing Strategy'));
			[ 'random', 'roundRobin', 'leastPing', 'leastLoad' ].forEach(v => o.value(v));
			o.default = 'random';

			const fallbackList = balancingNodes.filter(e => e.id !== sid).map(e => ({
				id: e.id, remark: e.remark, group: e.group, fallback: (e.o && e.o.fallback_node) || ''
			}));
			const MAX_DEPTH = 3;
			const willLoop = (startId, targetId, depth) => {
				depth = depth || 0;
				if (depth >= MAX_DEPTH) return false;
				const hit = fallbackList.find(x => x.id === targetId);
				if (!hit || !hit.fallback || hit.fallback === '_direct') return false;
				if (hit.fallback === startId) return true;
				return willLoop(startId, hit.fallback, depth + 1);
			};
			const getDepth = (id, depth) => {
				depth = depth || 0;
				if (depth >= MAX_DEPTH) return depth;
				const hit = fallbackList.find(x => x.id === id);
				if (!hit || !hit.fallback || hit.fallback === '_direct') return depth;
				return getDepth(hit.fallback, depth + 1);
			};
			const validFb = fallbackList.filter(v => getDepth(v.id) < MAX_DEPTH && !willLoop(sid, v.id));
			const fbItems = nodesHelper.buildGroupedItems(validFb.concat(normalNodes, socksNodes, urltestNodes), {
				staticItems: [
					{ value: '', label: _('Close(Not use)') },
					{ value: '_direct', label: _('Direct Connection') }
				]
			});
			const fbOpt = s.option(widgets.PWNodeListValue, 'fallback_node', _('Fallback Node'));
			fbOpt.setItems(fbItems);

			o = s.option(form.Flag, 'useCustomProbeUrl', _('Use Custom Probe URL'));
			o = s.option(form.Value, 'probeUrl', _('Probe URL'));
			nodesHelper.getProbeUrls().forEach(([ k, l ]) => o.value(k, l));
			o.default = 'https://www.google.com/generate_204';
			o.depends('useCustomProbeUrl', '1');

			o = s.option(form.Value, 'probeInterval', _('Probe Interval'));
			o.default = '1m'; o.placeholder = '1m';

			o = s.option(form.Value, 'expected', _('Preferred Node Count'));
			o.datatype = 'uinteger'; o.default = '2'; o.depends('balancingStrategy', 'leastLoad');
			o = s.option(form.Value, 'maxRTT', _('Maximum RTT (second)'));
			o.datatype = 'and(uinteger,range(1,10))'; o.default = '1'; o.depends('balancingStrategy', 'leastLoad');
			o = s.option(form.Value, 'tolerance', _('Failure Tolerance (%)'));
			o.datatype = 'and(uinteger,range(1,100))'; o.default = '10'; o.depends('balancingStrategy', 'leastLoad');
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
			// Normal node
			const addrOpt = s.option(form.Value, 'address', _('Address (Support Domain Name)'));
			const portOpt = s.option(form.Value, 'port', _('Port'));
			portOpt.datatype = 'port';

			let o = s.option(form.Value, 'uuid', _('ID')); o.password = true;
			o.depends('protocol', 'vmess'); o.depends('protocol', 'vless');

			o = s.option(form.Value, 'username', _('Username'));
			[ 'http', 'socks', 'masque' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'password', _('Password')); o.password = true;
			[ 'http', 'socks', 'shadowsocks', 'trojan', 'masque' ].forEach(p => o.depends('protocol', p));

			// MASQUE
			o = s.option(form.Flag, 'masque_warp', 'WARP'); o.default = '0'; o.depends('protocol', 'masque');
			[ [ 'masque_warp_private_key', _('WARP Device Private Key') ], [ 'masque_warp_public_key', _('WARP Endpoint Public Key') ] ].forEach(([ k, l ]) => {
				o = s.option(widgets.PWTextValue, k, l); o.rows = 3; o.wrap = 'off';
				o.depends({ protocol: 'masque', masque_warp: '1' });
				o.cfgvalue = (section) => (uci.get('passwall2', section, k) || '').replace(/\\n/g, '\n');
				o.write = (section, v) => uci.set('passwall2', section, k, String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n/g, '\\n'));
			});
			o = s.option(form.DynamicList, 'masque_warp_address', 'WARP ' + _('Local Address'));
			o.depends({ protocol: 'masque', masque_warp: '1' });
			o = s.option(form.Value, 'masque_path', _('MASQUE Path')); o.depends('protocol', 'masque');
			o = s.option(form.Value, 'masque_xmux_connections', _('MASQUE XMUX connections')); o.datatype = 'uinteger'; o.depends('protocol', 'masque');
			o = s.option(widgets.PWTextValue, 'masque_headers', _('Custom HTTP Headers'));
			o.rows = 5; o.wrap = 'off'; o.depends('protocol', 'masque');
			o.cfgvalue = (section) => (uci.get('passwall2', section, 'masque_headers') || '').replace(/\\n/g, '\n');
			o.validate = (section, v) => validateXrayHeaders(v);
			o.write = (section, v) => uci.set('passwall2', section, 'masque_headers', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n/g, '\\n'));

			o = s.option(form.ListValue, 'security', _('Encrypt Method'));
			[ 'auto', 'aes-128-gcm', 'chacha20-poly1305' ].forEach(v => o.value(v));
			o.depends('protocol', 'vmess');

			o = s.option(form.Value, 'encryption', _('Encrypt Method') + ' (encryption)');
			o.default = 'none'; o.placeholder = 'none'; o.depends('protocol', 'vless');
			o.write = (section, v) => uci.set('passwall2', section, 'encryption', String(v || '').trim() || 'none');

			o = s.option(form.ListValue, 'ss_method', _('Encrypt Method'));
			ssMethods.forEach(v => o.value(v)); o.depends('protocol', 'shadowsocks');

			o = s.option(form.ListValue, 'flow', _('flow'));
			o.default = ''; o.value('', _('Disable'));
			o.value('xtls-rprx-vision'); o.value('xtls-rprx-vision-udp443');
			o.depends('protocol', 'vless');

			// Hysteria2
			o = s.option(form.Value, 'hysteria2_hop', _('Port hopping range')); o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
			o = s.option(form.Value, 'hysteria2_hop_interval', _('Hop Interval(second)'));
			o.datatype = 'or(uinteger,portrange)'; o.default = '30'; o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
			o = s.option(form.Flag, 'hysteria2_realms', _('Realms')); o.default = '0'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_realm_url', _('Realm URL')); o.depends('hysteria2_realms', '1');
			o.validate = (section, v) => /^realm:\/\/[^@\s]+@[^/\s]+\/.+$/i.test(String(v || '').trim()) ? true : _('Invalid Realm URL.');
			o = s.option(form.DynamicList, 'hysteria2_realm_stun', _('Realm STUN'));
			o.default = [ 'stun.sip.us:3478', 'stun.nextcloud.com:3478', 'global.stun.twilio.com:3478' ];
			o.depends('hysteria2_realms', '1');
			o = s.option(form.Flag, 'hysteria2_realm_upnp', _('Enable') + ' UPnP/NAT-PMP'); o.default = '0'; o.depends('hysteria2_realms', '1');
			o = s.option(form.Value, 'hysteria2_auth_password', _('Auth Password')); o.password = true; o.depends('protocol', 'hysteria2');
			o = s.option(form.ListValue, 'hysteria2_obfs_type', _('Obfs Type'));
			o.value('', _('Disable')); o.value('salamander'); o.value('gecko'); o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_obfs_password', _('Obfs Password'));
			o.depends('hysteria2_obfs_type', 'salamander'); o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Value, 'hysteria2_obfs_MinPacketSize', _('Gecko Packet Size (min)')); o.datatype = 'uinteger'; o.default = '512'; o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Value, 'hysteria2_obfs_MaxPacketSize', _('Gecko Packet Size (max)')); o.datatype = 'uinteger'; o.default = '1200'; o.depends('hysteria2_obfs_type', 'gecko');
			o = s.option(form.Value, 'hysteria2_up_mbps', _('Max upload Mbps')); o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_down_mbps', _('Max download Mbps')); o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_stream_recv_win', _('QUIC stream receive window') + ' (MB)'); o.datatype = 'range(1,1000)'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_conn_recv_win', _('QUIC connection receive window') + ' (MB)'); o.datatype = 'range(1,1000)'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_idle_timeout', _('Idle Timeout')); o.datatype = 'range(4,120)'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Value, 'hysteria2_keep_alive_period', _('QUIC KeepAlive interval')); o.datatype = 'range(2,60)'; o.depends('protocol', 'hysteria2');
			o = s.option(form.Flag, 'hysteria2_disable_mtu_discovery', _('Disable MTU detection')); o.default = '0'; o.depends('protocol', 'hysteria2');

			// TLS & REALITY
			o = s.option(form.Flag, 'tls', _('TLS')); o.default = '0';
			[ 'vmess', 'vless', 'http', 'socks', 'trojan', 'shadowsocks' ].forEach(p => o.depends('protocol', p));
			o = s.option(form.Flag, 'reality', _('REALITY')); o.default = '0';
			[ 'raw', 'ws', 'grpc', 'httpupgrade', 'xhttp' ].forEach(t => o.depends({ tls: '1', transport: t }));

			o = s.option(form.ListValue, 'alpn', 'alpn'); o.default = 'default';
			alpnList.forEach(([ k, l ]) => o.value(k, l));
			o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'masque');

			o = s.option(form.Value, 'tls_serverName', 'SNI ' + _('Domain'));
			o.depends('tls', '1'); o.depends('protocol', 'hysteria2'); o.depends('protocol', 'masque');

			o = s.option(form.Value, 'tls_pinSHA256', _('TLS Chain Fingerprint (SHA256)'));
			o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'hysteria2'); o.depends('protocol', 'masque');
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

			o = s.option(form.Value, 'tls_CertByName', _('TLS Certificate Name (CertName)'));
			o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'hysteria2'); o.depends('protocol', 'masque');

			o = s.option(form.Flag, 'tls_certificate', _('TLS Certificate (PEM)')); o.default = '0';
			o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'hysteria2'); o.depends('protocol', 'masque');
			o = s.option(widgets.PWTextValue, 'tls_certificate_pem', ' ', _('Full certificate (chain), PEM format.'));
			o.rows = 5; o.wrap = 'off'; o.depends('tls_certificate', '1');
			o.cfgvalue = (section) => (uci.get('passwall2', section, 'tls_certificate_pem') || '').replace(/\\n/g, '\n');
			o.write = (section, v) => uci.set('passwall2', section, 'tls_certificate_pem', String(v || '').trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\\n'));

			o = s.option(form.Flag, 'ech', _('ECH')); o.default = '0';
			o.depends({ tls: '1', reality: '0' });
			o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
			o.depends('protocol', 'masque');
			o = s.option(widgets.PWTextValue, 'ech_config', _('ECH Config'));
			o.rows = 5; o.wrap = 'soft'; o.depends('ech', '1');
			o.write = (section, v) => uci.set('passwall2', section, 'ech_config', String(v || '').replace(/[\r\n]/g, '').trim());

			o = s.option(form.Value, 'reality_publicKey', _('Public Key')); o.depends({ tls: '1', reality: '1' });
			o = s.option(form.Value, 'reality_shortId', _('Short Id')); o.depends({ tls: '1', reality: '1' });
			o = s.option(form.Value, 'reality_spiderX', _('Spider X')); o.placeholder = '/'; o.depends({ tls: '1', reality: '1' });

			o = s.option(form.Flag, 'utls', _('uTLS')); o.default = '0'; o.depends({ tls: '1', reality: '0' });
			o = s.option(form.ListValue, 'fingerprint', _('Finger Print'));
			[ 'chrome', 'firefox', 'edge', 'safari', '360', 'qq', 'ios', 'android', 'random', 'randomized', 'unsafe' ].forEach(f => o.value(f));
			o.default = 'chrome';
			o.depends({ tls: '1', utls: '1' }); o.depends({ tls: '1', reality: '1' });

			o = s.option(form.Flag, 'use_mldsa65Verify', _('ML-DSA-65')); o.default = '0'; o.depends({ tls: '1', reality: '1' });
			o = s.option(widgets.PWTextValue, 'reality_mldsa65Verify', 'ML-DSA-65 ' + _('Public key'));
			o.rows = 5; o.wrap = 'soft'; o.depends('use_mldsa65Verify', '1');
			o.write = (section, v) => uci.set('passwall2', section, 'reality_mldsa65Verify', String(v || '').replace(/[\r\n]/g, '').trim());

			o = s.option(form.DynamicList, 'cipherSuites', _('Cipher Suites'));
			ciphers.forEach(c => o.value(c));
			o.depends({ tls: '1', reality: '0' }); o.depends('protocol', 'masque');

			// Transport
			o = s.option(form.ListValue, 'transport', _('Transport'));
			o.value('raw', 'RAW (TCP)'); o.value('mkcp', 'mKCP'); o.value('ws', 'WebSocket');
			o.value('grpc', 'gRPC'); o.value('httpupgrade', 'HttpUpgrade'); o.value('xhttp', 'XHTTP');
			[ 'vmess', 'vless', 'socks', 'shadowsocks', 'trojan' ].forEach(p => o.depends('protocol', p));

			o = s.option(form.Value, 'wireguard_public_key', _('Public Key')); o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_secret_key', _('Private Key')); o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_preSharedKey', _('Pre shared key')); o.depends('protocol', 'wireguard');
			o = s.option(form.DynamicList, 'wireguard_local_address', _('Local Address')); o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_mtu', _('MTU')); o.default = '1420'; o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_reserved', _('Reserved')); o.depends('protocol', 'wireguard');
			o = s.option(form.Value, 'wireguard_keepAlive', _('Keep Alive')); o.default = '0'; o.depends('protocol', 'wireguard');

			o = s.option(form.ListValue, 'tcp_guise', _('Camouflage Type'));
			o.value('none', 'none'); o.value('http', 'http'); o.depends('transport', 'raw');
			o = s.option(form.DynamicList, 'tcp_guise_http_host', _('HTTP Host')); o.depends('tcp_guise', 'http');
			o = s.option(form.DynamicList, 'tcp_guise_http_path', _('HTTP Path')); o.placeholder = '/'; o.depends('tcp_guise', 'http');

			o = s.option(form.ListValue, 'mkcp_guise', _('Camouflage Type'));
			headerTypes.forEach(h => o.value(h)); o.depends('transport', 'mkcp');
			o = s.option(form.Value, 'mkcp_domain', _('Camouflage Domain')); o.depends('mkcp_guise', 'dns');
			o = s.option(form.Value, 'mkcp_mtu', _('KCP MTU')); o.datatype = 'uinteger'; o.default = '1350'; o.depends('transport', 'mkcp');
			o = s.option(form.Value, 'mkcp_seed', _('KCP Seed')); o.depends('transport', 'mkcp');

			o = s.option(form.Value, 'ws_host', _('WebSocket Host')); o.depends('transport', 'ws');
			o = s.option(form.Value, 'ws_path', _('WebSocket Path')); o.placeholder = '/'; o.depends('transport', 'ws');
			o = s.option(form.Value, 'ws_heartbeatPeriod', _('HeartbeatPeriod(second)')); o.datatype = 'integer'; o.depends('transport', 'ws');

			o = s.option(form.Value, 'grpc_serviceName', 'ServiceName'); o.depends('transport', 'grpc');
			o = s.option(form.ListValue, 'grpc_mode', 'gRPC ' + _('Transfer mode')); o.value('gun'); o.value('multi'); o.depends('transport', 'grpc');
			o = s.option(form.Flag, 'grpc_health_check', _('Health check')); o.depends('transport', 'grpc');
			o = s.option(form.Value, 'grpc_idle_timeout', _('Idle timeout')); o.default = '10'; o.depends('grpc_health_check', '1');
			o = s.option(form.Value, 'grpc_health_check_timeout', _('Health check timeout')); o.default = '20'; o.depends('grpc_health_check', '1');
			o = s.option(form.Flag, 'grpc_permit_without_stream', _('Permit without stream')); o.default = '0'; o.depends('grpc_health_check', '1');
			o = s.option(form.Value, 'grpc_initial_windows_size', _('Initial Windows Size')); o.default = '0'; o.depends('transport', 'grpc');

			o = s.option(form.Value, 'httpupgrade_host', _('HttpUpgrade Host')); o.depends('transport', 'httpupgrade');
			o = s.option(form.Value, 'httpupgrade_path', _('HttpUpgrade Path')); o.placeholder = '/'; o.depends('transport', 'httpupgrade');

			o = s.option(form.ListValue, 'xhttp_mode', 'XHTTP ' + _('Mode')); o.default = 'auto';
			[ 'auto', 'packet-up', 'stream-up', 'stream-one' ].forEach(v => o.value(v)); o.depends('transport', 'xhttp');
			o = s.option(form.Value, 'xhttp_host', _('XHTTP Host')); o.depends('transport', 'xhttp');
			o = s.option(form.Value, 'xhttp_path', _('XHTTP Path')); o.placeholder = '/'; o.depends('transport', 'xhttp');
			o = s.option(form.Flag, 'use_xhttp_extra', _('XHTTP Extra')); o.default = '0'; o.depends('transport', 'xhttp');
			o = s.option(widgets.PWTextValue, 'xhttp_extra', ' ', _('An XHttpObject in JSON format, used for sharing.'));
			o.rows = 10; o.wrap = 'off'; o.datatype = 'json'; o.depends('use_xhttp_extra', '1');
			o.cfgvalue = (section) => val.decodeBase64(uci.get('passwall2', section, 'xhttp_extra') || '');
			o.write = (section, v) => {
				const clean = String(v || '').trim();
				uci.set('passwall2', section, 'xhttp_extra', val.encodeBase64(clean));
				try {
					const d = JSON.parse(clean);
					const addr = (d.extra && d.extra.downloadSettings && d.extra.downloadSettings.address)
						|| (d.downloadSettings && d.downloadSettings.address) || '';
					if (addr) uci.set('passwall2', section, 'download_address', addr.replace(/^\[|\]$/g, ''));
					else uci.unset('passwall2', section, 'download_address');
				} catch (e) {
					uci.unset('passwall2', section, 'download_address');
				}
			};
			o.remove = (section) => {
				uci.unset('passwall2', section, 'xhttp_extra');
				uci.unset('passwall2', section, 'download_address');
			};

			o = s.option(form.Value, 'user_agent', _('User-Agent')); o.default = '';
			uaList.forEach(([ k, l ]) => o.value(k, l));
			o.depends('tcp_guise', 'http');
			[ 'ws', 'httpupgrade', 'xhttp', 'grpc' ].forEach(t => o.depends('transport', t));
			o.depends('protocol', 'masque');

			// Mux
			o = s.option(form.Flag, 'mux', _('Multiplex') + ' (Mux)');
			o.depends('protocol', 'vmess'); o.depends('protocol', 'vless');
			o = s.option(form.Value, 'mux_concurrency', _('Mux concurrency')); o.default = '0'; o.depends('mux', '1');
			o = s.option(form.Value, 'xudp_concurrency', _('XUDP Mux concurrency')); o.default = '8'; o.depends('mux', '1');
			o = s.option(form.ListValue, 'xudp_proxy_udp443', _('XUDP UDP/443 policy'));
			o.value('', _('Default')); o.value('reject', _('Reject')); o.value('allow', _('Allow multiplexing')); o.value('skip', _('Skip multiplexing'));
			o.default = ''; o.depends('mux', '1');

			// FinalMask
			o = s.option(form.Flag, 'use_finalmask', 'FinalMask'); o.default = '0';
			[ 'vmess', 'vless', 'trojan', 'shadowsocks', 'wireguard', 'masque' ].forEach(p => o.depends('protocol', p));
			o.depends({ protocol: 'hysteria2', hysteria2_realms: '0' });
			o = s.option(widgets.PWTextValue, 'finalmask', ' ', _('An FinalMaskObject in JSON format, used for sharing.'));
			o.rows = 10; o.wrap = 'off'; o.datatype = 'json'; o.depends('use_finalmask', '1');
			o.cfgvalue = (section) => val.decodeBase64(uci.get('passwall2', section, 'finalmask') || '');
			o.write = (section, v) => uci.set('passwall2', section, 'finalmask', val.encodeBase64(String(v || '').trim()));

			const tfoOpt = s.option(form.Flag, 'tcp_fast_open', 'TCP ' + _('Fast Open')); tfoOpt.default = '0';
			const mptcpOpt = s.option(form.Flag, 'tcpMptcp', 'tcpMptcp'); mptcpOpt.default = '0';

			const drOpt = s.option(form.ListValue, 'domain_resolver', _('Domain DNS Resolve'));
			drOpt.value('', _('Auto')); drOpt.value('tcp', 'TCP'); drOpt.value('udp', 'UDP'); drOpt.value('https', 'HTTPS');
			o = s.option(form.Value, 'domain_resolver_dns', 'DNS'); o.datatype = 'or(ipaddr,ipaddrport)';
			o.value('114.114.114.114'); o.value('223.5.5.5:53'); o.default = '114.114.114.114';
			o.depends('domain_resolver', 'tcp'); o.depends('domain_resolver', 'udp');
			o = s.option(form.Value, 'domain_resolver_dns_https', 'DNS');
			o.value('https://120.53.53.53/dns-query', 'DNSPod'); o.value('https://223.5.5.5/dns-query', 'AliDNS'); o.default = 'https://120.53.53.53/dns-query';
			o.depends('domain_resolver', 'https');

			const dsOpt = s.option(form.ListValue, 'domain_strategy', _('Domain Strategy'));
			dsOpt.default = ''; dsOpt.value('', _('Auto')); dsOpt.value('UseIPv4', _('IPv4 Only')); dsOpt.value('UseIPv6', _('IPv6 Only'));
			const heOpt = s.option(form.Flag, 'happy_eyeballs', _('Enable Happy Eyeballs')); heOpt.default = '0';

			protoKeys.filter(k => !k.startsWith('_')).forEach(p => {
				const cond = p === 'hysteria2' ? { protocol: p, hysteria2_realms: '0' } : { protocol: p };
				addrOpt.depends(cond);
				portOpt.depends(cond);
				drOpt.depends(cond);
				heOpt.depends(cond);
				dsOpt.depends(Object.assign({}, cond, { happy_eyeballs: '0' }));
				if (p !== 'hysteria2') {
					tfoOpt.depends('protocol', p);
					mptcpOpt.depends('protocol', p);
				}
			});
		}

		// Chain proxy
		const cp = s.option(form.ListValue, 'chain_proxy', _('Chain Proxy'));
		cp.value('', _('Close(Not use)'));
		if (protoVal !== '_iface' && protoVal !== '_balancing') {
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
		oPre.depends('chain_proxy', '1');

		const oIface = s.option(form.Value, 'outbound_iface', _('Outbound Interface'));
		oIface.depends('chain_proxy', '3');
		oIface.value('', _('All'));
		(netInfo.devices || []).forEach(d => oIface.value(d.name, d.label));

		const oLand = s.option(widgets.PWNodeListValue, 'to_node', _('Landing Node'), _('Only support a layer of proxy.'));
		oLand.setItems(landItems);
		oLand.depends('chain_proxy', '2');
	}
});
