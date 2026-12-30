'use strict';
'require baseclass';
'require validation';

function isJson(str) {
	try {
		const result = JSON.parse(str);
		return typeof result === 'object' && result !== null;
	} catch (e) {
		return false;
	}
}

function isTimeHHMM(str) {
	const m = String(str).match(/^(\d?\d):(\d\d)$/);
	if (!m) return false;
	const hour = parseInt(m[1], 10);
	const minute = parseInt(m[2], 10);
	return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function isBase64(str) {
	if (!str) return false;
	return /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$/.test(String(str));
}

function isUUID(str) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(str));
}

function decodeIfBase64(str) {
	try {
		let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
		while (s.length % 4) s += '=';
		const bin = atob(s);
		const bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		const rebytes = new TextEncoder().encode(decoded);
		let rebin = '';
		for (let i = 0; i < rebytes.length; i++) rebin += String.fromCharCode(rebytes[i]);
		if (btoa(rebin).replace(/=+$/, '') === s.replace(/=+$/, ''))
			return decoded;
	} catch (e) {}
	return str;
}

function encodeBase64(str) {
	if (str == null) return '';
	const bytes = new TextEncoder().encode(String(str));
	let bin = '';
	for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
	return btoa(bin);
}

function decodeBase64(str) {
	if (!str) return '';
	try {
		let s = String(str).trim().replace(/-/g, '+').replace(/_/g, '/');
		while (s.length % 4) s += '=';
		const bin = atob(s);
		const bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		return new TextDecoder('utf-8').decode(bytes);
	} catch (e) {
		return '';
	}
}

function parseValidator(expr) {
	try {
		return validation.parseType(expr);
	} catch (e) {
		return null;
	}
}

function testType(expr, value) {
	if (value === undefined || value === null || value === '') return false;
	const res = validation.parseInputType ? null : null;
	void res;
	const fn = validation.types[expr];
	if (fn) {
		const ctx = { value: String(value), assert(cond, msg) { return cond ? true : msg; } };
		return fn.apply(ctx) === true;
	}
	return false;
}

function isIPv4(v) {
	const parts = String(v).split('.');
	if (parts.length !== 4) return false;
	return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isIPv4Mask(v) {
	const [ ip, mask ] = String(v).split('/');
	if (!isIPv4(ip)) return false;
	if (mask === undefined) return true;
	if (!/^\d{1,2}$/.test(mask)) return false;
	const m = Number(mask);
	return m >= 0 && m <= 32;
}

function isIPv6(v) {
	const s = String(v).replace(/^\[|\]$/g, '');
	if (!s.includes(':')) return false;
	if (s.includes(':::')) return false;
	const halves = s.split('::');
	if (halves.length > 2) return false;
	const validGroup = g => /^[0-9a-fA-F]{1,4}$/.test(g);
	if (halves.length === 2) {
		const left = halves[0] ? halves[0].split(':') : [];
		const right = halves[1] ? halves[1].split(':') : [];
		if (left.length + right.length >= 8) return false;
		if (right.length && right[right.length - 1].includes('.')) {
			if (!isIPv4(right.pop())) return false;
			if (left.length + right.length >= 6) return false;
		}
		return left.every(validGroup) && right.every(validGroup);
	}
	const groups = s.split(':');
	if (groups.length === 7 && groups[6].includes('.')) {
		return isIPv4(groups.pop()) && groups.every(validGroup);
	}
	return groups.length === 8 && groups.every(validGroup);
}

function isIPv6Mask(v) {
	const [ ip, mask ] = String(v).split('/');
	if (!isIPv6(ip)) return false;
	if (mask === undefined) return true;
	if (!/^\d{1,3}$/.test(mask)) return false;
	const m = Number(mask);
	return m >= 0 && m <= 128;
}

function isIPAddr(v) {
	return isIPv4(v) || isIPv6(v);
}

function isMAC(v) {
	return /^[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5}$/.test(String(v));
}

function isIPRange(v) {
	const m = String(v).match(/^(\d{1,3}(?:\.\d{1,3}){3})-(\d{1,3}(?:\.\d{1,3}){3})$/);
	return !!(m && isIPv4(m[1]) && isIPv4(m[2]));
}

function isHostname(v) {
	const s = String(v);
	if (!s || s.length > 253) return false;
	if (isIPv4(s) || isIPv6(s)) return true;
	return /^[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?(?:\.[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)*$/.test(s);
}

function isPort(v) {
	return /^\d{1,5}$/.test(String(v)) && Number(v) >= 0 && Number(v) <= 65535;
}

function isHostPort(v) {
	const m = String(v).match(/^([^:\[\]]+):(\d{1,5})$/);
	return !!(m && isHostname(m[1]) && isPort(m[2]));
}

function isIPv6AddrPort(v) {
	const m = String(v).match(/^\[([^\]]+)\]:(\d{1,5})$/);
	return !!(m && isIPv6(m[1]) && isPort(m[2]));
}

function cleanText(text) {
	return String(text || '')
		.replace(/\t/g, ' ')
		.replace(/\u00a0/g, ' ')
		.replace(/\u3000/g, ' ')
		.replace(/^\s+/, '')
		.replace(/\s+$/, '\n')
		.replace(/\r\n/g, '\n')
		.replace(/[ \t]*\n[ \t]*/g, '\n');
}

function validateDoH(value, allowIPv6) {
	if (!value) return true;
	const parts = String(value).split(',');
	if (!parts[0] || !/^https?:\/\//i.test(parts[0].trim()))
		return _('DoH request address') + ' ' + _('Format must be:') + ' URL,IP';
	for (let i = 1; i < parts.length; i++) {
		const v = parts[i].trim();
		if (!v) continue;
		const ok = allowIPv6 ? (isIPv4Mask(v) || isIPv6Mask(v)) : isIPv4Mask(v);
		if (!ok)
			return _('DoH request address') + ' ' + _('Format must be:') + ' URL,IP';
	}
	return true;
}

function validateDomainList(value) {
	const text = cleanText(value);
	const lines = text.split(/\r?\n/);
	for (const raw of lines) {
		const host = raw.trim();
		if (!host || host.startsWith('#')) continue;
		if (host.startsWith('regexp:')) continue;
		if (host.startsWith('geosite:')) continue;
		if (/^ext:[\w-][\w.-]*\.dat:[\w-][\w.-]*$/.test(host)) continue;
		if (host.startsWith('rule-set:') || host.startsWith('rs:')) {
			const idx = host.indexOf(':');
			const rest = host.slice(idx + 1);
			if (rest.startsWith('local:') || rest.startsWith('remote:')) continue;
		}
		if (/\s/.test(host)) continue;
		let check = host;
		if (host.startsWith('domain:')) check = host.slice(7);
		else if (host.startsWith('full:')) check = host.slice(5);
		if (!isHostname(check))
			return check + ' ' + _('Not valid domain name, please re-enter!');
	}
	return true;
}

function validateIPList(value) {
	const text = cleanText(value);
	const lines = text.split(/\r?\n/);
	for (const raw of lines) {
		const ip = raw.trim();
		if (!ip || ip.startsWith('#')) continue;
		if (ip.startsWith('geoip:') && !/\s/.test(ip)) continue;
		if (ip.startsWith('rule-set:') || ip.startsWith('rs:')) {
			const idx = ip.indexOf(':');
			const rest = ip.slice(idx + 1);
			if (rest.startsWith('local:') || rest.startsWith('remote:')) continue;
		}
		if (!isIPv4Mask(ip) && !isIPv6Mask(ip))
			return ip + ' ' + _('Not valid IP format, please re-enter!');
	}
	return true;
}

function validateDirectIPList(value) {
	const text = cleanText(value);
	const lines = text.split(/\r?\n/);
	for (const raw of lines) {
		const ip = raw.trim();
		if (!ip || ip.startsWith('#') || ip.startsWith('geoip:')) continue;
		if (!isIPv4Mask(ip) && !isIPv6Mask(ip))
			return ip + ' ' + _('Not valid IP format, please re-enter!');
	}
	return true;
}

// Register custom validators with LuCI validation module
if (validation && validation.types) {
	validation.types.base64 = function() {
		return this.assert(isBase64(this.value), _('Must be Base64 text!'));
	};
	validation.types.json = function() {
		return this.assert(isJson(this.value), _('Must be JSON text!'));
	};
	validation.types.timehhmm = function() {
		return this.assert(isTimeHHMM(this.value), _('valid time (hh:mm)'));
	};
	validation.types.uuid = function() {
		return this.assert(isUUID(this.value), _('Must be UUID format!'));
	};
}

return baseclass.extend({
	isJson,
	isTimeHHMM,
	isBase64,
	isUUID,
	decodeIfBase64,
	encodeBase64,
	decodeBase64,
	isIPv4,
	isIPv4Mask,
	isIPv6,
	isIPv6Mask,
	isIPAddr,
	isMAC,
	isIPRange,
	isHostname,
	isPort,
	isHostPort,
	isIPv6AddrPort,
	cleanText,
	validateDoH,
	validateDomainList,
	validateIPList,
	validateDirectIPList,
	parseValidator,
	testType,
	arraysEqual(a, b) {
		if (a === b) return true;
		if (a == null || b == null || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
		return true;
	}
});
