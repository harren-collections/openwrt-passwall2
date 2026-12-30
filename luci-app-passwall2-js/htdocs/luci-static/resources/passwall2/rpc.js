'use strict';
'require baseclass';
'require rpc';
'require ui';

const APP = 'passwall2';
const BASE_PATH = 'admin/services/' + APP;

const callGetEnv = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_env',
	params: [ 'cache_keys' ],
	expect: {}
});

const callGetNetworkInfo = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_network_info',
	expect: {}
});

const callGetValidNodes = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_valid_nodes',
	expect: {}
});

const callGetNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_node',
	params: [ 'id' ],
	expect: {}
});

const callGetShuntRules = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_shunt_rules',
	params: [ 'id' ],
	expect: {}
});

const callGetNowUseNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_now_use_node',
	expect: {}
});

const callGetRuleStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_rule_status',
	expect: {}
});

const callReadFile = rpc.declare({
	object: 'luci.passwall2',
	method: 'read_file',
	params: [ 'path' ],
	expect: {}
});

const callWriteFile = rpc.declare({
	object: 'luci.passwall2',
	method: 'write_file',
	params: [ 'path', 'content' ],
	expect: {}
});

const callAddNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'add_node',
	params: [ 'group', 'leave_type_unset' ],
	expect: {}
});

const callCopyNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'copy_node',
	params: [ 'section' ],
	expect: {}
});

const callSetNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'set_node',
	params: [ 'type', 'config', 'section' ],
	expect: {}
});

const callUpdateConfig = rpc.declare({
	object: 'luci.passwall2',
	method: 'update_config',
	params: [ 'id', 'data' ],
	expect: {}
});

const callClearAllNodes = rpc.declare({
	object: 'luci.passwall2',
	method: 'clear_all_nodes',
	expect: {}
});

const callDeleteSelectNodes = rpc.declare({
	object: 'luci.passwall2',
	method: 'delete_select_nodes',
	params: [ 'ids', 'commit' ],
	expect: {}
});

const callReassignGroup = rpc.declare({
	object: 'luci.passwall2',
	method: 'reassign_group',
	params: [ 'ids', 'group' ],
	expect: {}
});

const callSaveNodeListOpt = rpc.declare({
	object: 'luci.passwall2',
	method: 'save_node_list_opt',
	params: [ 'option', 'value' ],
	expect: {}
});

const callLinkAddNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'link_add_node',
	params: [ 'chunk', 'chunk_index', 'total_chunks', 'group' ],
	expect: {}
});

const callSocksAutoswitchAddNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'socks_autoswitch_add_node',
	params: [ 'id', 'key' ],
	expect: {}
});

const callSocksAutoswitchRemoveNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'socks_autoswitch_remove_node',
	params: [ 'id', 'key' ],
	expect: {}
});

const callAddShuntRule = rpc.declare({
	object: 'luci.passwall2',
	method: 'add_shunt_rule',
	params: [ 'add_name', 'group' ],
	expect: {}
});

const callDeleteSelectShuntRules = rpc.declare({
	object: 'luci.passwall2',
	method: 'delete_select_shunt_rules',
	params: [ 'ids', 'commit' ],
	expect: {}
});

const callReorderSections = rpc.declare({
	object: 'luci.passwall2',
	method: 'reorder_sections',
	params: [ 'config', 'order' ],
	expect: {}
});

const callIndexStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'index_status',
	expect: {}
});

const callHaproxyStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'haproxy_status',
	expect: {}
});

const callSocksStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'socks_status',
	params: [ 'index', 'id' ],
	expect: {}
});

const callConnectStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'connect_status',
	params: [ 'url' ],
	expect: {}
});

const callPingNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'ping_node',
	params: [ 'index', 'address', 'port', 'type' ],
	expect: {}
});

const callUrltestNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'urltest_node',
	params: [ 'index', 'id' ],
	expect: {}
});

const callGenClientConfig = rpc.declare({
	object: 'luci.passwall2',
	method: 'gen_client_config',
	params: [ 'id' ],
	expect: {}
});

const callGetLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_log',
	expect: {}
});

const callClearLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'clear_log',
	expect: {}
});

const callGetRedirLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_redir_log',
	params: [ 'id' ],
	expect: {}
});

const callGetSocksLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'get_socks_log',
	params: [ 'name' ],
	expect: {}
});

const callUpdateRules = rpc.declare({
	object: 'luci.passwall2',
	method: 'update_rules',
	params: [ 'update' ],
	expect: {}
});

const callRollbackRules = rpc.declare({
	object: 'luci.passwall2',
	method: 'rollback_rules',
	params: [ 'type' ],
	expect: {}
});

const callFlushSet = rpc.declare({
	object: 'luci.passwall2',
	method: 'flush_set',
	params: [ 'reload' ],
	expect: {}
});

const callGeoView = rpc.declare({
	object: 'luci.passwall2',
	method: 'geo_view',
	params: [ 'action', 'value' ],
	expect: {}
});

const callSubscribeDelNode = rpc.declare({
	object: 'luci.passwall2',
	method: 'subscribe_del_node',
	params: [ 'remark' ],
	expect: {}
});

const callSubscribeDelAll = rpc.declare({
	object: 'luci.passwall2',
	method: 'subscribe_del_all',
	expect: {}
});

const callSubscribeManual = rpc.declare({
	object: 'luci.passwall2',
	method: 'subscribe_manual',
	params: [ 'section', 'url' ],
	expect: {}
});

const callSubscribeManualAll = rpc.declare({
	object: 'luci.passwall2',
	method: 'subscribe_manual_all',
	params: [ 'sections', 'urls' ],
	expect: {}
});

const callServerStatus = rpc.declare({
	object: 'luci.passwall2',
	method: 'server_status',
	params: [ 'index', 'id' ],
	expect: {}
});

const callServerUpdateConfig = rpc.declare({
	object: 'luci.passwall2',
	method: 'server_update_config',
	params: [ 'id', 'data' ],
	expect: {}
});

const callServerLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'server_log',
	params: [ 'id' ],
	expect: {}
});

const callServerGetLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'server_get_log',
	expect: {}
});

const callServerClearLog = rpc.declare({
	object: 'luci.passwall2',
	method: 'server_clear_log',
	expect: {}
});

const callAppVersion = rpc.declare({
	object: 'luci.passwall2',
	method: 'app_version',
	expect: {}
});

const callAppCheck = rpc.declare({
	object: 'luci.passwall2',
	method: 'app_check',
	expect: {}
});

const callAppUpdate = rpc.declare({
	object: 'luci.passwall2',
	method: 'app_update',
	params: [ 'id', 'task', 'url', 'size', 'total_size', 'part', 'force', 'languages' ],
	expect: {}
});

const callComVersion = rpc.declare({
	object: 'luci.passwall2',
	method: 'com_version',
	params: [ 'name' ],
	expect: {}
});

const callComCheck = rpc.declare({
	object: 'luci.passwall2',
	method: 'com_check',
	params: [ 'name' ],
	expect: {}
});

const callComUpdate = rpc.declare({
	object: 'luci.passwall2',
	method: 'com_update',
	params: [ 'name', 'task', 'id', 'url', 'size', 'total_size', 'file', 'subfix' ],
	expect: {}
});

const callCreateBackup = rpc.declare({
	object: 'luci.passwall2',
	method: 'create_backup',
	expect: {}
});

const callRestoreBackup = rpc.declare({
	object: 'luci.passwall2',
	method: 'restore_backup',
	params: [ 'filename', 'chunk', 'chunk_index', 'total_chunks' ],
	expect: {}
});

const callResetConfig = rpc.declare({
	object: 'luci.passwall2',
	method: 'reset_config',
	expect: {}
});

const callShowMenu = rpc.declare({
	object: 'luci.passwall2',
	method: 'show_menu',
	expect: {}
});

const callHideMenu = rpc.declare({
	object: 'luci.passwall2',
	method: 'hide_menu',
	expect: {}
});

const callFetchCertSha256 = rpc.declare({
	object: 'luci.passwall2',
	method: 'fetch_certsha256',
	params: [ 'id' ],
	expect: {}
});

const callGenWireguardKey = rpc.declare({
	object: 'luci.passwall2',
	method: 'gen_wireguard_key',
	expect: {}
});

const callGenUuid = rpc.declare({
	object: 'luci.passwall2',
	method: 'gen_uuid',
	expect: {}
});

const callGenRandomChar = rpc.declare({
	object: 'luci.passwall2',
	method: 'gen_random_char',
	params: [ 'length' ],
	expect: {}
});

const loadedScripts = {};

function asArray(v) {
	return Array.isArray(v) ? v : [];
}

function asObject(v) {
	return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
}

return baseclass.extend({
	appname: APP,
	config: 'passwall2',
	serverConfig: 'passwall2_server',

	url(page, params) {
		let path = page ? (BASE_PATH + '/' + page) : BASE_PATH;
		let u = L.url(path);
		if (params && typeof params === 'object') {
			const qs = new URLSearchParams();
			Object.keys(params).forEach(k => {
				if (params[k] !== undefined && params[k] !== null)
					qs.set(k, String(params[k]));
			});
			const s = qs.toString();
			if (s) u += '?' + s;
		}
		return u;
	},

	getQueryParam(name) {
		return new URLSearchParams(window.location.search).get(name);
	},

	replaceQueryParams(updates) {
		const url = new URL(window.location.href);
		Object.keys(updates).forEach(k => {
			if (updates[k] === null || updates[k] === undefined || updates[k] === '')
				url.searchParams.delete(k);
			else
				url.searchParams.set(k, String(updates[k]));
		});
		window.history.replaceState({}, '', url.toString());
	},

	go(page, params) {
		window.location.href = this.url(page, params);
	},

	openLogViewer(type, id) {
		window.open(this.url('log_viewer', { type, id }), '_blank');
	},

	loadCSS() {
		if (document.getElementById('pw2-stylesheet')) return;
		const link = E('link', {
			id: 'pw2-stylesheet',
			rel: 'stylesheet',
			href: L.resource('passwall2/passwall2.css')
		});
		document.head.appendChild(link);
	},

	loadScript(src) {
		if (loadedScripts[src]) return loadedScripts[src];
		loadedScripts[src] = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = src;
			s.onload = () => resolve();
			s.onerror = () => reject(new Error('Failed to load ' + src));
			document.head.appendChild(s);
		});
		return loadedScripts[src];
	},

	notify(msg, type) {
		ui.addNotification(null, E('p', msg), type || 'info');
	},

	b64ToBlob(b64, mime) {
		const binary = atob(b64);
		const len = binary.length;
		const bytes = new Uint8Array(len);
		for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
		return new Blob([ bytes ], { type: mime || 'application/octet-stream' });
	},

	downloadBlob(blob, filename) {
		const url = window.URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		window.URL.revokeObjectURL(url);
	},

	formatBytes(bytes) {
		if (!bytes || bytes < 1024) return (bytes || 0) + ' B';
		const units = [ 'KB', 'MB', 'GB' ];
		let n = bytes / 1024;
		let i = 0;
		while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
		return n.toFixed(1) + ' ' + units[i];
	},

	genRandomChar(length) {
		const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
		const len = length || 8;
		let out = '';
		const buf = new Uint8Array(len);
		if (window.crypto && window.crypto.getRandomValues) {
			window.crypto.getRandomValues(buf);
			for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
		} else {
			for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
		}
		return out;
	},

	getEnv: (cacheKeys) => callGetEnv(cacheKeys || []).then(res => {
		res = asObject(res);
		res.com_order = asArray(res.com_order);
		res.coms = asArray(res.coms);
		res.bins = asObject(res.bins);
		res.cache_vars = asObject(res.cache_vars);
		return res;
	}),
	getNetworkInfo: () => callGetNetworkInfo().then(res => {
		res = asObject(res);
		res.devices = asArray(res.devices);
		res.networks = asArray(res.networks);
		res.mac_hints = asArray(res.mac_hints);
		res.firewall_zones = asArray(res.firewall_zones);
		res.users = asArray(res.users);
		res.groups = asArray(res.groups);
		return res;
	}),
	getValidNodes: () => callGetValidNodes().then(res => {
		res = asObject(res);
		const rawList = asObject(res.node_list);
		const nodeList = {};
		Object.keys(rawList).forEach(k => {
			nodeList[k] = asArray(rawList[k]);
		});
		return {
			nodes: asArray(res.nodes),
			node_list: nodeList
		};
	}),
	getNode: (id) => callGetNode(id || '').then(res => {
		res = asObject(res);
		if (!id) res.nodes = asArray(res.nodes);
		else res.node = asObject(res.node);
		return res;
	}),
	getShuntRules: (id) => callGetShuntRules(id || '').then(res => {
		res = asObject(res);
		if (!id) res.rules = asArray(res.rules);
		else res.rule = asObject(res.rule);
		return res;
	}),
	getNowUseNode: () => callGetNowUseNode(),
	getRuleStatus: () => callGetRuleStatus(),
	readFile: (path) => callReadFile(path),
	writeFile: (path, content) => callWriteFile(path, content),
	addNode: (group, leaveTypeUnset) => callAddNode(group || 'default', !!leaveTypeUnset),
	copyNode: (section) => callCopyNode(section),
	setNode: (type, config, section) => callSetNode(type, config, section),
	updateConfig: (id, data) => callUpdateConfig(id, typeof data === 'string' ? data : JSON.stringify(data)),
	clearAllNodes: () => callClearAllNodes(),
	deleteSelectNodes: (ids, commit) => callDeleteSelectNodes(Array.isArray(ids) ? ids.join(',') : ids, commit !== false),
	reassignGroup: (ids, group) => callReassignGroup(Array.isArray(ids) ? ids.join(',') : ids, group || 'default'),
	saveNodeListOpt: (option, value) => callSaveNodeListOpt(option, String(value)),
	linkAddNode: (chunk, chunkIndex, totalChunks, group) => callLinkAddNode(chunk, chunkIndex, totalChunks, group || 'default'),
	socksAutoswitchAddNode: (id, key) => callSocksAutoswitchAddNode(id, key),
	socksAutoswitchRemoveNode: (id, key) => callSocksAutoswitchRemoveNode(id, key),
	addShuntRule: (addName, group) => callAddShuntRule(addName || '', group || 'default'),
	deleteSelectShuntRules: (ids, commit) => callDeleteSelectShuntRules(Array.isArray(ids) ? ids.join(',') : ids, commit !== false),
	reorderSections: (config, order) => callReorderSections(config || 'passwall2', order || []),
	indexStatus: () => callIndexStatus(),
	haproxyStatus: () => callHaproxyStatus(),
	socksStatus: (index, id) => callSocksStatus(index || 0, id),
	connectStatus: (url) => callConnectStatus(url),
	pingNode: (index, address, port, type) => callPingNode(index || 0, address, String(port || ''), type || 'icmp'),
	urltestNode: (index, id) => callUrltestNode(index || 0, id),
	genClientConfig: (id) => callGenClientConfig(id),
	getLog: () => callGetLog(),
	clearLog: () => callClearLog(),
	getRedirLog: (id) => callGetRedirLog(id),
	getSocksLog: (name) => callGetSocksLog(name),
	updateRules: (update) => callUpdateRules(update),
	rollbackRules: (type) => callRollbackRules(type),
	flushSet: (reload) => callFlushSet(!!reload),
	geoView: (action, value) => callGeoView(action, value),
	subscribeDelNode: (remark) => callSubscribeDelNode(remark),
	subscribeDelAll: () => callSubscribeDelAll(),
	subscribeManual: (section, url) => callSubscribeManual(section, url),
	subscribeManualAll: (sections, urls) => callSubscribeManualAll(
		Array.isArray(sections) ? sections.join(',') : sections,
		Array.isArray(urls) ? urls.join(',') : urls
	),
	serverStatus: (index, id) => callServerStatus(index || 0, id),
	serverUpdateConfig: (id, data) => callServerUpdateConfig(id, typeof data === 'string' ? data : JSON.stringify(data)),
	serverLog: (id) => callServerLog(id),
	serverGetLog: () => callServerGetLog(),
	serverClearLog: () => callServerClearLog(),
	appVersion: () => callAppVersion(),
	appCheck: () => callAppCheck(),
	appUpdate: (opts) => callAppUpdate(
		opts.id || '', opts.task || '', opts.url || '',
		String(opts.size || ''), String(opts.total_size || ''),
		opts.part || 0, opts.force || '', opts.languages || ''
	),
	comVersion: (name) => callComVersion(name),
	comCheck: (name) => callComCheck(name),
	comUpdate: (opts) => callComUpdate(
		opts.name || '', opts.task || '', opts.id || '',
		opts.url || '', String(opts.size || ''), String(opts.total_size || ''),
		opts.file || '', opts.subfix || ''
	),
	createBackup: () => callCreateBackup(),
	restoreBackup: (filename, chunk, chunkIndex, totalChunks) => callRestoreBackup(filename, chunk, chunkIndex, totalChunks),
	resetConfig: () => callResetConfig(),
	showMenu: () => callShowMenu(),
	hideMenu: () => callHideMenu(),
	fetchCertSha256: (id) => callFetchCertSha256(id),
	genWireguardKey: () => callGenWireguardKey(),
	genUuid: () => callGenUuid(),
	genRandomCharRpc: (length) => callGenRandomChar(length || 8)
});
