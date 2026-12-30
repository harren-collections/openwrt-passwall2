'use strict';
'require baseclass';
'require uci';
'require ui';
'require passwall2.rpc as pw';
'require passwall2.validators as val';

function b64SafeEnc(str) {
	return val.encodeBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64SafeDec(str) {
	if (!str) return '';
	return val.decodeBase64(String(str));
}

function formatHost(addr) {
	if (!addr) return '';
	const s = String(addr).trim();
	if (s.includes(':') && !s.startsWith('[')) return '[' + s + ']';
	return s;
}

function unbracket(addr) {
	return String(addr || '').replace(/^\[|\]$/g, '');
}

function appendParams(params, key, valStr) {
	if (valStr !== undefined && valStr !== null && String(valStr) !== '') {
		params.set(key, String(valStr));
	}
}

function buildShareUrl(sid) {
	const n = uci.get('passwall2', sid);
	if (!n) return null;
	const type = n.type || '';
	const proto = n.protocol || '';
	const alias = n.remarks || '';
	const host = formatHost(n.address);
	const port = n.port || '';
	const params = new URLSearchParams();

	const appendTls = (isHy2) => {
		if (n.fingerprint) appendParams(params, 'fp', n.fingerprint);
		if (n.reality === '1') {
			appendParams(params, 'security', 'reality');
			appendParams(params, 'pbk', n.reality_publicKey);
			appendParams(params, 'sid', n.reality_shortId);
			appendParams(params, 'spx', n.reality_spiderX);
			appendParams(params, 'pqv', n.reality_mldsa65Verify);
		} else if (!isHy2) {
			appendParams(params, 'security', 'tls');
		}
		if (n.alpn && n.alpn !== 'default') appendParams(params, 'alpn', n.alpn);
		appendParams(params, 'sni', n.tls_serverName);
		if (n.tls_allowInsecure === '1') appendParams(params, isHy2 ? 'insecure' : 'allowinsecure', '1');
		appendParams(params, 'pcs', n.tls_pinSHA256);
		if (isHy2) appendParams(params, 'pinSHA256', n.tls_pinSHA256);
		appendParams(params, 'vcn', n.tls_CertByName);
		if (n.ech === '1') appendParams(params, 'ech', n.ech_config);
	};

	const appendTransport = () => {
		let tr = n.transport || 'tcp';
		if (tr === 'raw') tr = 'tcp';
		if (tr === 'mkcp') tr = 'kcp';
		appendParams(params, 'type', tr);
		if (tr === 'ws') {
			appendParams(params, 'host', n.ws_host);
			appendParams(params, 'path', n.ws_path);
		} else if (tr === 'http') {
			const hh = Array.isArray(n.http_host) ? n.http_host.join(',') : (n.http_host || '');
			appendParams(params, 'host', hh);
			appendParams(params, 'path', n.http_path);
		} else if (tr === 'tcp') {
			appendParams(params, 'headerType', n.tcp_guise);
			const th = Array.isArray(n.tcp_guise_http_host) ? n.tcp_guise_http_host.join(',') : (n.tcp_guise_http_host || '');
			const tp = Array.isArray(n.tcp_guise_http_path) ? n.tcp_guise_http_path.join(',') : (n.tcp_guise_http_path || '');
			appendParams(params, 'host', th);
			appendParams(params, 'path', tp);
		} else if (tr === 'kcp') {
			appendParams(params, 'headerType', n.mkcp_guise);
			appendParams(params, 'seed', n.mkcp_seed);
		} else if (tr === 'grpc') {
			appendParams(params, 'serviceName', n.grpc_serviceName);
			appendParams(params, 'path', n.grpc_serviceName);
			appendParams(params, 'mode', n.grpc_mode);
		} else if (tr === 'httpupgrade') {
			appendParams(params, 'host', n.httpupgrade_host);
			appendParams(params, 'path', n.httpupgrade_path);
		} else if (tr === 'xhttp') {
			appendParams(params, 'host', n.xhttp_host);
			appendParams(params, 'path', n.xhttp_path);
			appendParams(params, 'mode', n.xhttp_mode);
			if (n.use_xhttp_extra === '1' && n.xhttp_extra) {
				appendParams(params, 'extra', val.decodeBase64(n.xhttp_extra));
			}
		}
	};

	if (type === 'SSR') {
		const ssr = [
			host, port, n.protocol || '', n.method || '', n.obfs || '', b64SafeEnc(n.password || '')
		].join(':') + '/?obfsparam=' + b64SafeEnc(n.obfs_param || '') +
			'&protoparam=' + b64SafeEnc(n.protocol_param || '') +
			'&remarks=' + b64SafeEnc(alias);
		return 'ssr://' + b64SafeEnc(ssr);
	}

	if (type === 'SS-Rust' || ((type === 'sing-box' || type === 'Xray') && proto === 'shadowsocks')) {
		const method = n.method || n.ss_method || '';
		const pwStr = n.password || '';
		if (n.tcp_fast_open === '1') params.set('tfo', '1');
		if (n.plugin_enabled === '1' && n.plugin && n.plugin !== 'none') {
			const p = (n.plugin === 'simple-obfs' ? 'obfs-local' : n.plugin) + (n.plugin_opts ? ';' + n.plugin_opts : '');
			params.set('plugin', p);
		} else if (type === 'sing-box' || type === 'Xray') {
			appendTransport();
			if (n.tls === '1') appendTls(false);
			if (n.uot === '1') params.set('udp', '1');
			if (n.use_finalmask === '1' && n.finalmask) params.set('fm', val.decodeBase64(n.finalmask));
		}
		const qs = params.toString();
		return 'ss://' + b64SafeEnc(method + ':' + pwStr) + '@' + host + ':' + port + (qs ? '/?' + qs : '') + '#' + encodeURIComponent(alias);
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'vmess') {
		let tr = n.transport || 'tcp';
		if (tr === 'raw') tr = 'tcp';
		if (tr === 'mkcp') tr = 'kcp';
		const info = {
			v: '2', ps: alias, add: n.address || '', port: String(port), id: n.uuid || '',
			net: tr, scy: n.security || 'auto', security: n.security || 'auto'
		};
		if (tr === 'ws') { info.host = n.ws_host || ''; info.path = n.ws_path || ''; }
		else if (tr === 'http') { info.host = Array.isArray(n.http_host) ? n.http_host.join(',') : (n.http_host || ''); info.path = n.http_path || ''; }
		else if (tr === 'tcp') {
			info.type = n.tcp_guise || 'none';
			if (info.type === 'http') {
				info.host = Array.isArray(n.tcp_guise_http_host) ? n.tcp_guise_http_host.join(',') : (n.tcp_guise_http_host || '');
				info.path = Array.isArray(n.tcp_guise_http_path) ? n.tcp_guise_http_path.join(',') : (n.tcp_guise_http_path || '');
			}
		} else if (tr === 'kcp') { info.type = n.mkcp_guise || 'none'; info.seed = n.mkcp_seed || ''; }
		else if (tr === 'grpc') { info.path = n.grpc_serviceName || ''; }
		if (n.tls === '1') {
			info.tls = 'tls';
			info.sni = n.tls_serverName || '';
			if (n.alpn && n.alpn !== 'default') info.alpn = n.alpn;
			if (n.fingerprint) info.fp = n.fingerprint;
			if (n.tls_pinSHA256) info.pcs = n.tls_pinSHA256;
			if (n.tls_allowInsecure === '1') info.insecure = '1';
		}
		if (n.tcp_fast_open === '1') info.tfo = '1';
		return 'vmess://' + val.encodeBase64(JSON.stringify(info));
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'vless') {
		appendTransport();
		params.set('encryption', type === 'sing-box' ? 'none' : (n.encryption || 'none'));
		if (n.tls === '1') {
			appendTls(false);
			if (n.flow) params.set('flow', n.flow);
		}
		if (n.tcp_fast_open === '1') params.set('tfo', '1');
		if (n.use_finalmask === '1' && n.finalmask) params.set('fm', val.decodeBase64(n.finalmask));
		return 'vless://' + encodeURIComponent(n.uuid || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'trojan') {
		appendTransport();
		if (n.tls === '1') appendTls(false);
		else params.set('security', 'none');
		if (n.tcp_fast_open === '1') params.set('tfo', '1');
		if (n.use_finalmask === '1' && n.finalmask) params.set('fm', val.decodeBase64(n.finalmask));
		return 'trojan://' + encodeURIComponent(n.password || '') + '@' + host + ':' + port + '/?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'hysteria2') {
		appendTls(true);
		if (n.hysteria2_obfs_type) {
			params.set('obfs', n.hysteria2_obfs_type);
			appendParams(params, 'obfs-password', n.hysteria2_obfs_password);
			if (n.hysteria2_obfs_type === 'gecko') {
				appendParams(params, 'minPacketSize', n.hysteria2_obfs_MinPacketSize);
				appendParams(params, 'maxPacketSize', n.hysteria2_obfs_MaxPacketSize);
			}
		}
		appendParams(params, 'mport', n.hysteria2_hop);
		if (n.use_finalmask === '1' && n.finalmask) params.set('fm', val.decodeBase64(n.finalmask));
		const auth = n.hysteria2_auth_password ? encodeURIComponent(n.hysteria2_auth_password) + '@' : '';
		return 'hysteria2://' + auth + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if (type === 'sing-box' && proto === 'tuic') {
		appendParams(params, 'sni', n.tls_serverName);
		if (n.tls_disable_sni === '1') params.set('disable_sni', '1');
		if (n.tuic_alpn && n.tuic_alpn !== 'default') params.set('alpn', n.tuic_alpn);
		appendParams(params, 'congestion_control', n.tuic_congestion_control);
		appendParams(params, 'udp_relay_mode', n.tuic_udp_relay_mode);
		if (n.tls_allowInsecure === '1') params.set('allowinsecure', '1');
		appendParams(params, 'pcs', n.tls_pinSHA256);
		return 'tuic://' + encodeURIComponent(n.uuid || '') + ':' + encodeURIComponent(n.password || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if (type === 'sing-box' && proto === 'anytls') {
		if (n.tls === '1') appendTls(true);
		return 'anytls://' + encodeURIComponent(n.password || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if (type === 'sing-box' && proto === 'naive') {
		const scheme = n.naive_quic === '1' ? 'naive+quic' : 'naive+https';
		params.set('security', 'tls');
		appendParams(params, 'sni', n.tls_serverName);
		appendParams(params, 'insecure-concurrency', n.naive_insecure_concurrency);
		if (n.ech === '1') appendParams(params, 'ech', n.ech_config);
		if (n.uot === '1') params.set('uot', '1');
		if (n.naive_quic === '1') appendParams(params, 'congestion_control', n.naive_congestion_control);
		return scheme + '://' + encodeURIComponent(n.username || '') + ':' + encodeURIComponent(n.password || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if (type === 'sing-box' && proto === 'snell') {
		params.set('psk', n.snell_psk || '');
		if (n.password) params.set('userkey', n.password);
		appendParams(params, 'version', n.snell_version);
		if (n.snell_version === '4') {
			appendParams(params, 'obfs', n.snell_obfs_mode);
			appendParams(params, 'obfs-host', n.snell_obfs_host);
		} else {
			appendParams(params, 'mode', n.snell_mode);
		}
		if (n.snell_reuse === '1') params.set('reuse', '1');
		return 'snell://' + encodeURIComponent(n.snell_psk || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if ((type === 'Xray' || type === 'sing-box') && proto === 'wireguard') {
		appendParams(params, 'publickey', n.wireguard_public_key);
		appendParams(params, 'presharedkey', n.wireguard_preSharedKey);
		const addrs = Array.isArray(n.wireguard_local_address) ? n.wireguard_local_address.join(',') : (n.wireguard_local_address || '');
		if (addrs) params.set('address', addrs);
		appendParams(params, 'reserved', n.wireguard_reserved);
		appendParams(params, 'mtu', n.wireguard_mtu);
		appendParams(params, 'persistent-keepalive', n.wireguard_keepAlive);
		return 'wireguard://' + encodeURIComponent(n.wireguard_secret_key || '') + '@' + host + ':' + port + '?' + params.toString() + '#' + encodeURIComponent(alias);
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'socks') {
		const auth = (n.username || n.password) ? b64SafeEnc((n.username || '') + ':' + (n.password || '')) + '@' : '';
		if (n.uot === '1') params.set('uot', '1');
		if (n.tcp_fast_open === '1') params.set('tfo', '1');
		const qs = params.toString();
		return 'socks://' + auth + host + ':' + port + (qs ? '?' + qs : '') + '#' + encodeURIComponent(alias);
	}

	if ((type === 'sing-box' || type === 'Xray') && proto === 'http') {
		const scheme = n.tls === '1' ? 'https' : 'http';
		const auth = (n.username || n.password) ? encodeURIComponent(n.username || '') + ':' + encodeURIComponent(n.password || '') + '@' : '';
		if (n.tls === '1') appendTls(true);
		if (n.tcp_fast_open === '1') params.set('tfo', '1');
		const qs = params.toString();
		return scheme + '://' + auth + host + ':' + port + (qs ? '?' + qs : '') + '#' + encodeURIComponent(alias);
	}

	return null;
}

function showQrModal(url) {
	pw.loadScript(L.resource('passwall2/qrcode.min.js')).then(() => {
		const qrBox = E('div', { class: 'pw-qr-box' });
		const urlLen = new TextEncoder().encode(url).length;
		if (urlLen + (urlLen !== url.length ? 3 : 0) > 1273) {
			alert(_('Share URL is too long to generate a QR code.'));
			return;
		}
		ui.showModal(_('QR Code'), [
			qrBox,
			E('textarea', { class: 'cbi-input-textarea pw-mono', rows: 4, readonly: 'readonly', style: 'width:100%;box-sizing:border-box;margin-top:8px;' }, url),
			E('div', { class: 'right', style: 'margin-top:10px;' }, [
				E('button', { type: 'button', class: 'btn', click: ui.hideModal }, _('Close'))
			])
		]);
		new window.QRCode(qrBox, {
			text: url,
			width: 220,
			height: 220,
			correctLevel: window.QRCode.CorrectLevel.H
		});
	});
}

function importFromUrl(sid, rawLink, env) {
	const link = String(rawLink || '').split(/\r?\n/)[0].replace(/&amp;/gi, '&').trim();
	const sep = link.indexOf('://');
	if (sep <= 0) return { ok: false, error: _('Invalid Share URL Format') };
	const scheme = link.slice(0, sep).toLowerCase();
	const rest = link.slice(sep + 3);
	const setFields = (obj) => {
		Object.keys(obj).forEach(k => {
			if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') uci.set('passwall2', sid, k, obj[k]);
			else uci.unset('passwall2', sid, k);
		});
	};
	const pickCore = (preferred) => {
		if (preferred === 'xray' && env.has_xray) return 'Xray';
		if (preferred === 'sing-box' && env.has_singbox) return 'sing-box';
		if (env.has_xray) return 'Xray';
		if (env.has_singbox) return 'sing-box';
		if (env.has_sslocal) return 'SS-Rust';
		return '';
	};

	try {
		if (scheme === 'ssr') {
			const sstr = b64SafeDec(rest.replace(/#.*/, '').trim());
			const [ url0, q ] = sstr.split('/?');
			const m = url0.match(/^(.+):([^:]+):([^:]*):([^:]+):([^:]*):([^:]+)/);
			if (!m) return { ok: false, error: _('Invalid Share URL Format') };
			const p = new URLSearchParams(q || '');
			setFields({
				type: 'SSR',
				address: unbracket(m[1]),
				port: m[2],
				protocol: m[3],
				method: m[4],
				obfs: m[5],
				password: b64SafeDec(m[6]),
				obfs_param: b64SafeDec(p.get('obfsparam') || ''),
				protocol_param: b64SafeDec(p.get('protoparam') || ''),
				remarks: p.get('remarks') ? b64SafeDec(p.get('remarks')) : undefined
			});
			return { ok: true };
		}

		if (scheme === 'ss') {
			const hashIdx = rest.indexOf('#');
			const remark = hashIdx >= 0 ? decodeURIComponent(rest.slice(hashIdx + 1)) : '';
			const mainPart = (hashIdx >= 0 ? rest.slice(0, hashIdx) : rest).replace('/?', '?');
			const qIdx = mainPart.indexOf('?');
			const qs = new URLSearchParams(qIdx >= 0 ? mainPart.slice(qIdx + 1) : '');
			const body = qIdx >= 0 ? mainPart.slice(0, qIdx) : mainPart;
			let server = '', port = '', method = '', password = '';
			const atIdx = body.indexOf('@');
			if (atIdx >= 0) {
				const uiStr = b64SafeDec(decodeURIComponent(body.slice(0, atIdx)));
				const cIdx = uiStr.indexOf(':');
				method = cIdx >= 0 ? uiStr.slice(0, cIdx) : '';
				password = cIdx >= 0 ? uiStr.slice(cIdx + 1) : body.slice(0, atIdx);
				const hostPart = body.slice(atIdx + 1);
				const lastColon = hostPart.lastIndexOf(':');
				server = unbracket(hostPart.slice(0, lastColon));
				port = hostPart.slice(lastColon + 1);
			} else {
				const dec = b64SafeDec(decodeURIComponent(body));
				const m = dec.match(/^([^:]+):(.+)@([^:]+):(\d+)$/);
				if (!m) return { ok: false, error: _('Invalid Share URL Format') };
				method = m[1]; password = m[2]; server = unbracket(m[3]); port = m[4];
			}
			const core = pickCore(env.has_sslocal && !qs.get('type') ? 'SS-Rust' : (env.has_singbox ? 'sing-box' : 'xray'));
			const fields = {
				type: core === 'SS-Rust' ? 'SS-Rust' : core,
				address: server, port, password, remarks: remark || undefined,
				tcp_fast_open: qs.get('tfo') === '1' ? '1' : '0'
			};
			if (core === 'SS-Rust') fields.method = method;
			else { fields.protocol = 'shadowsocks'; fields.ss_method = method; }
			setFields(fields);
			return { ok: true };
		}

		if (scheme === 'vmess') {
			const info = JSON.parse(b64SafeDec(rest.replace(/#.*/, '').trim()));
			const core = pickCore('xray');
			const net = info.net === 'kcp' ? 'mkcp' : (info.net === 'tcp' && core === 'Xray' ? 'raw' : (info.net || 'tcp'));
			setFields({
				type: core,
				protocol: 'vmess',
				remarks: info.ps || undefined,
				address: unbracket(info.add),
				port: String(info.port || ''),
				uuid: info.id || '',
				alter_id: String(info.aid || '0'),
				security: info.scy || info.security || 'auto',
				transport: net,
				ws_host: net === 'ws' ? info.host : undefined,
				ws_path: net === 'ws' ? info.path : undefined,
				grpc_serviceName: net === 'grpc' ? info.path : undefined,
				tls: info.tls === 'tls' ? '1' : '0',
				tls_serverName: info.sni || undefined,
				alpn: info.alpn || undefined,
				fingerprint: info.fp || undefined,
				tls_pinSHA256: info.pcs || undefined,
				tls_allowInsecure: info.insecure === '1' ? '1' : '0'
			});
			return { ok: true };
		}

		// URL-style schemes: vless, trojan, hysteria2/hy2, tuic, anytls, socks, http/https, wireguard, naive+https/naive+quic
		const u = new URL('https://' + rest);
		const qs = u.searchParams;
		const remark = u.hash ? decodeURIComponent(u.hash.slice(1)) : '';
		const addr = unbracket(u.hostname);
		const port = u.port;
		const user = decodeURIComponent(u.username || '');
		const pass = decodeURIComponent(u.password || '');

		if (scheme === 'vless' || scheme === 'trojan') {
			const core = pickCore('xray');
			const trRaw = qs.get('type') || 'tcp';
			const tr = trRaw === 'tcp' && core === 'Xray' ? 'raw' : (trRaw === 'kcp' ? 'mkcp' : trRaw);
			const sec = qs.get('security') || (scheme === 'trojan' ? 'tls' : 'none');
			setFields({
				type: core,
				protocol: scheme,
				remarks: remark || undefined,
				address: addr, port,
				uuid: scheme === 'vless' ? user : undefined,
				password: scheme === 'trojan' ? user : undefined,
				encryption: scheme === 'vless' ? (qs.get('encryption') || 'none') : undefined,
				flow: qs.get('flow') || undefined,
				transport: tr,
				ws_host: tr === 'ws' ? qs.get('host') : undefined,
				ws_path: tr === 'ws' ? qs.get('path') : undefined,
				httpupgrade_host: tr === 'httpupgrade' ? qs.get('host') : undefined,
				httpupgrade_path: tr === 'httpupgrade' ? qs.get('path') : undefined,
				xhttp_host: tr === 'xhttp' ? qs.get('host') : undefined,
				xhttp_path: tr === 'xhttp' ? qs.get('path') : undefined,
				xhttp_mode: tr === 'xhttp' ? qs.get('mode') : undefined,
				grpc_serviceName: tr === 'grpc' ? (qs.get('serviceName') || qs.get('path')) : undefined,
				tls: (sec === 'tls' || sec === 'reality') ? '1' : '0',
				reality: sec === 'reality' ? '1' : '0',
				reality_publicKey: qs.get('pbk') || undefined,
				reality_shortId: qs.get('sid') || undefined,
				reality_spiderX: qs.get('spx') || undefined,
				fingerprint: qs.get('fp') || undefined,
				utls: qs.get('fp') ? '1' : '0',
				alpn: qs.get('alpn') || undefined,
				tls_serverName: qs.get('sni') || undefined,
				tls_allowInsecure: (qs.get('allowinsecure') === '1' || qs.get('insecure') === '1') ? '1' : '0',
				tls_pinSHA256: qs.get('pcs') || undefined
			});
			return { ok: true };
		}

		if (scheme === 'hysteria2' || scheme === 'hy2') {
			const core = pickCore('sing-box');
			setFields({
				type: core,
				protocol: 'hysteria2',
				remarks: remark || undefined,
				address: addr, port,
				hysteria2_auth_password: pass ? (user + ':' + pass) : user,
				hysteria2_obfs_type: qs.get('obfs') || undefined,
				hysteria2_obfs_password: qs.get('obfs-password') || undefined,
				hysteria2_hop: qs.get('mport') || undefined,
				tls_serverName: qs.get('sni') || undefined,
				tls_allowInsecure: qs.get('insecure') === '1' ? '1' : '0',
				tls_pinSHA256: qs.get('pinSHA256') || qs.get('pcs') || undefined
			});
			return { ok: true };
		}

		if (scheme === 'tuic' || scheme === 'anytls' || scheme === 'naive+https' || scheme === 'naive+quic') {
			const proto = scheme.startsWith('naive') ? 'naive' : scheme;
			setFields({
				type: 'sing-box',
				protocol: proto,
				remarks: remark || undefined,
				address: addr, port,
				uuid: proto === 'tuic' ? user : undefined,
				username: proto === 'naive' ? user : undefined,
				password: proto === 'anytls' ? user : pass,
				tls: proto === 'anytls' ? '1' : undefined,
				tls_serverName: qs.get('sni') || undefined,
				tls_allowInsecure: (qs.get('insecure') === '1' || qs.get('allowinsecure') === '1') ? '1' : '0',
				tls_pinSHA256: qs.get('pcs') || undefined,
				naive_quic: scheme === 'naive+quic' ? '1' : undefined,
				tuic_congestion_control: qs.get('congestion_control') || undefined,
				tuic_udp_relay_mode: qs.get('udp_relay_mode') || undefined,
				tuic_alpn: qs.get('alpn') || undefined
			});
			return { ok: true };
		}

		if (scheme === 'wireguard') {
			setFields({
				type: pickCore('xray'),
				protocol: 'wireguard',
				remarks: remark || undefined,
				address: addr, port,
				wireguard_secret_key: user,
				wireguard_public_key: qs.get('publickey') || undefined,
				wireguard_preSharedKey: qs.get('presharedkey') || undefined,
				wireguard_local_address: qs.get('address') ? qs.get('address').split(',') : undefined,
				wireguard_mtu: qs.get('mtu') || undefined,
				wireguard_reserved: qs.get('reserved') || undefined
			});
			return { ok: true };
		}

		return { ok: false, error: _('Not a supported scheme:') + ' ' + scheme };
	} catch (e) {
		return { ok: false, error: _('Invalid Share URL Format') + ' (' + e.message + ')' };
	}
}

return baseclass.extend({
	buildShareUrl,
	showQrModal,
	importFromUrl
});
