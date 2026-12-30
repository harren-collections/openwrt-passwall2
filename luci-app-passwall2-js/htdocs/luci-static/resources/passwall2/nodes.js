'use strict';
'require baseclass';
'require uci';
'require passwall2.rpc as pw';

function isNormalNode(e) {
	if (!e || typeof e !== 'object') return false;
	if (!e.protocol || !e.protocol.startsWith('_')) {
		return !!(e.type && (e.address || e.protocol === '_custom'));
	}
	return false;
}

function getNodeRemarks(n) {
	if (!n) return '';
	let remarks = n.remarks || n['.name'] || '';
	const t = n.type || '';
	const p = n.protocol || '';
	if (p === '_shunt') return _('Shunt') + '：[' + remarks + ']';
	if (p === '_balancing') return _('Load Balancing') + '：[' + remarks + ']';
	if (p === '_urltest') return _('URLTest') + '：[' + remarks + ']';
	if (p === '_iface') return _('Interface') + '：[' + remarks + ']';
	if (t === 'sing-box') return 'Sing-Box：[' + remarks + ']';
	if (t === 'Xray') return 'Xray：[' + remarks + ']';
	if (t === 'SS-Rust') return 'SS-Rust：[' + remarks + ']';
	if (t === 'SSR') return 'SSR：[' + remarks + ']';
	return remarks;
}

function matchNodeRule(name, rule) {
	if (!name) return false;
	if (!rule || !String(rule).trim()) return true;
	const orGroups = String(rule).split('||').map(s => s.trim()).filter(Boolean);
	if (!orGroups.length) return true;
	for (const group of orGroups) {
		const parts = group.split('&&').map(s => s.trim()).filter(Boolean);
		let ok = true;
		for (let p of parts) {
			let neg = false;
			if (p.startsWith('!')) {
				neg = true;
				p = p.slice(1).trim();
			}
			let hit = false;
			if (p.startsWith('^') && p.endsWith('$')) hit = (name === p.slice(1, -1));
			else if (p.startsWith('^')) hit = name.startsWith(p.slice(1));
			else if (p.endsWith('$')) hit = name.endsWith(p.slice(0, -1));
			else hit = name.includes(p);
			if (neg ? hit : !hit) { ok = false; break; }
		}
		if (ok) return true;
	}
	return false;
}

function renameGroupReferences(oldName, newName) {
	if (!oldName || oldName === newName) return;
	const oldLower = oldName.toLowerCase();
	const oldEnc = encodeURIComponent(oldName);
	const newEnc = encodeURIComponent(newName);
	uci.sections('passwall2', 'nodes').forEach(n => {
		const sid = n['.name'];
		if (n.group && n.group.toLowerCase() === oldLower) {
			uci.set('passwall2', sid, 'group', newName);
		}
		if ((n.protocol === '_balancing' || n.protocol === '_urltest') && n.node_group) {
			const gs = String(n.node_group).split(/\s+/).filter(Boolean).map(g => (g === oldEnc ? newEnc : g));
			uci.set('passwall2', sid, 'node_group', gs.join(' '));
		}
	});
}

function getAllGroups(excludeSid) {
	const set = new Set();
	uci.sections('passwall2', 'nodes').forEach(s => {
		if (excludeSid && s['.name'] === excludeSid) return;
		if (s.group && s.group !== '') set.add(s.group);
	});
	return Array.from(set);
}

function getShuntRuleGroups(excludeSid) {
	const set = new Set();
	uci.sections('passwall2', 'shunt_rules').forEach(s => {
		if (excludeSid && s['.name'] === excludeSid) return;
		if (s.group && s.group !== '') set.add(s.group);
	});
	return Array.from(set);
}

function buildGroupedItems(nodes, opts) {
	opts = opts || {};
	const items = [];
	if (opts.staticItems) {
		opts.staticItems.forEach(it => items.push({
			value: it.value,
			label: it.label,
			group: '',
			static: true
		}));
	}
	(Array.isArray(nodes) ? nodes : []).forEach(n => {
		if (opts.filter && !opts.filter(n)) return;
		const id = n.id || n['.name'];
		items.push({
			value: id,
			label: n.remark || getNodeRemarks(n),
			group: (n.group && n.group !== '') ? n.group : _('default'),
			raw: n
		});
	});
	return items;
}

function buildTimeOptions() {
	const opts = [ [ '0:00', '0:00' ] ];
	for (let t = 0; t <= 23; t++) {
		const v = (t === 12) ? (t + ':30') : (t === 23) ? (t + ':59') : (t + ':00');
		if (v !== '0:00') opts.push([ v, v ]);
	}
	return opts;
}

function buildWeekModeOptions(includeLoop) {
	const opts = [ [ '', _('Disable') ] ];
	if (includeLoop) opts.push([ '8', _('Loop Mode') ]);
	opts.push(
		[ '7', _('Every day') ],
		[ '1', _('Every Monday') ],
		[ '2', _('Every Tuesday') ],
		[ '3', _('Every Wednesday') ],
		[ '4', _('Every Thursday') ],
		[ '5', _('Every Friday') ],
		[ '6', _('Every Saturday') ],
		[ '0', _('Every Sunday') ]
	);
	return opts;
}

function getSubscribeTypeOptions(env) {
	const ss = [], trojan = [], vmess = [], vless = [], hy2 = [], other = [];
	if (env.has_sslocal) ss.push('shadowsocks-rust');
	if (env.has_singbox) {
		[ ss, trojan, vmess, vless, hy2, other ].forEach(arr => arr.push('sing-box'));
	}
	if (env.has_xray) {
		[ ss, trojan, vmess, vless, other ].forEach(arr => arr.push('xray'));
		if (env.xray_has_hy2) hy2.push('xray');
	}
	return { ss, trojan, vmess, vless, hy2, other };
}

function getProbeUrls() {
	return [
		[ 'https://cp.cloudflare.com/', 'Cloudflare' ],
		[ 'https://www.gstatic.com/generate_204', 'Gstatic' ],
		[ 'https://www.google.com/generate_204', 'Google' ],
		[ 'https://www.youtube.com/generate_204', 'YouTube' ],
		[ 'https://connect.rom.miui.com/generate_204', 'MIUI (CN)' ],
		[ 'https://connectivitycheck.platform.hicloud.com/generate_204', 'HiCloud (CN)' ],
		[ 'https://wifi.vivo.com.cn/generate_204', 'VIVO (CN)' ]
	];
}

function getGhProxies() {
	return [
		[ '', _('Close(Not use)') ],
		[ 'https://gh-proxy.org', 'https://gh-proxy.org' ],
		[ 'https://v4.gh-proxy.org', 'https://v4.gh-proxy.org' ],
		[ 'https://cdn.gh-proxy.org', 'https://cdn.gh-proxy.org' ],
		[ 'https://ghfast.top', 'https://ghfast.top' ]
	];
}

function formatNodeTypeBadge(n) {
	const t = n.type || '';
	const p = n.protocol || '';
	if (p === '_shunt') return 'Shunt';
	if (p === '_balancing') return 'Load Balancing';
	if (p === '_urltest') return 'URLTest';
	if (p === '_iface') return 'Interface';
	if (p === '_custom') return (t === 'sing-box' ? 'Sing-Box' : t) + ' Custom';
	return (t === 'sing-box' ? 'Sing-Box' : t) + (p ? ' ' + p : '');
}

return baseclass.extend({
	isNormalNode,
	getNodeRemarks,
	matchNodeRule,
	renameGroupReferences,
	getAllGroups,
	getShuntRuleGroups,
	buildGroupedItems,
	buildTimeOptions,
	buildWeekModeOptions,
	getSubscribeTypeOptions,
	getProbeUrls,
	getGhProxies,
	formatNodeTypeBadge,
	getEditUrl(nodeId) {
		if (!nodeId || nodeId.startsWith('_')) return null;
		if (nodeId.startsWith('socks_')) return pw.url('socks_config', { id: nodeId });
		return pw.url('node_config', { id: nodeId });
	}
});
