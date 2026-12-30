'use strict';
'require view';
'require form';
'require uci';
'require poll';
'require passwall2.rpc as pw';
'require passwall2.widgets as widgets';

function formatServerType(sid) {
	let type = uci.get('passwall2_server', sid, 'type') || '';
	if (type === 'sing-box' || type === 'Xray') {
		let proto = uci.get('passwall2_server', sid, 'protocol') || '';
		const map = {
			vmess: 'VMess', vless: 'VLESS', shadowsocks: 'SS', shadowsocksr: 'SSR',
			wireguard: 'WG', hysteria: 'HY', hysteria2: 'HY2', anytls: 'AnyTLS'
		};
		if (map[proto]) proto = map[proto];
		else if (uci.get('passwall2_server', sid, 'custom') === '1') proto = _('Custom Config');
		else if (proto) proto = proto.charAt(0).toUpperCase() + proto.slice(1);
		if (type === 'sing-box') type = 'Sing-Box';
		return (type + ' ' + proto).trim();
	}
	return type;
}

return view.extend({
	load() {
		pw.loadCSS();
		return uci.load('passwall2_server');
	},

	render() {
		const cfg = 'passwall2_server';
		const m = new form.Map(cfg);

		const t = m.section(form.NamedSection, 'global', 'global', _('Server-Side'));
		t.anonymous = true;
		t.addremove = false;
		const en = t.option(form.Flag, 'enable', _('Enable'));
		en.rmempty = false;

		const sServer = m.section(form.TableSection, 'server', _('Servers Manager'));
		sServer.anonymous = true;
		sServer.addremove = true;
		sServer.sortable = true;
		sServer.extedit = (sid) => pw.url('server_config', { id: sid });
		widgets.attachExternalEdit(sServer, (sid) => pw.url('server_config', { id: sid }));
		sServer.handleAdd = () => {
			pw.genRandomCharRpc(8).then(res => {
				const uid = (res && res.result) || pw.genRandomChar(8);
				uci.add(cfg, 'server', uid);
				uci.set(cfg, uid, 'enable', '1');
				return uci.save().then(() => { window.location.href = pw.url('server_config', { id: uid }); });
			});
		};

		let o = sServer.option(form.Flag, 'enable', _('Enable'));
		o.rmempty = false;

		const statusBadges = {};
		o = sServer.option(form.DummyValue, '_status', _('Status'));
		o.renderWidget = (sid) => {
			const span = E('span', { class: 'pw-muted' }, _('Collecting data...'));
			statusBadges[sid] = span;
			return span;
		};

		sServer.option(form.DummyValue, 'remarks', _('Remarks'));

		o = sServer.option(form.DummyValue, '_type', _('Type'));
		o.cfgvalue = (sid) => formatServerType(sid);

		sServer.option(form.DummyValue, 'port', _('Port'));

		o = sServer.option(form.Flag, 'log', _('Log'));
		o.default = '1'; o.rmempty = false;

		o = sServer.option(form.Button, '_log_btn', _('Log'));
		o.inputtitle = _('Log');
		o.inputstyle = 'add';
		o.onclick = (ev, sid) => pw.openLogViewer('server', sid);

		const sUser = m.section(form.TableSection, 'user', _('Users Manager'));
		sUser.anonymous = true;
		sUser.addremove = true;
		sUser.sortable = true;
		sUser.extedit = (sid) => pw.url('server_user_config', { id: sid });
		widgets.attachExternalEdit(sUser, (sid) => pw.url('server_user_config', { id: sid }));
		sUser.handleAdd = () => {
			pw.genRandomCharRpc(8).then(res => {
				const uid = (res && res.result) || pw.genRandomChar(8);
				uci.add(cfg, 'user', uid);
				return uci.save().then(() => { window.location.href = pw.url('server_user_config', { id: uid }); });
			});
		};
		sUser.handleRemove = (sid) => {
			uci.sections(cfg, 'server').forEach(srv => {
				const sn = srv['.name'];
				if (srv.user === sid) uci.set(cfg, sn, 'user', '');
				if (Array.isArray(srv.users) && srv.users.includes(sid)) {
					uci.set(cfg, sn, 'users', srv.users.filter(x => x !== sid));
				}
			});
			uci.remove(cfg, sid);
		};

		sUser.option(form.DummyValue, 'username', _('Username'));
		sUser.option(form.DummyValue, 'password', _('Password'));
		sUser.option(form.DummyValue, 'uuid', 'UUID');

		// Embedded server log section
		let firstLoad = false;
		const logArea = E('textarea', {
			class: 'cbi-input-textarea pw-log-area',
			rows: 18,
			wrap: 'off',
			readonly: 'readonly'
		});
		const logSection = E('div', { class: 'cbi-section' }, [
			E('h3', {}, _('Logs')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-remove',
				click() {
					pw.serverClearLog().then(() => { logArea.value = ''; });
				}
			}, _('Clear logs')),
			logArea
		]);
		poll.add(() => pw.serverGetLog().then(res => {
			const atBottom = (logArea.scrollTop + logArea.clientHeight >= logArea.scrollHeight - 16);
			logArea.value = (res && res.content) || '';
			if (!firstLoad || atBottom) {
				logArea.scrollTop = logArea.scrollHeight;
				firstLoad = true;
			}
		}), 3);

		return m.render().then(mapEl => {
			Object.keys(statusBadges).forEach((sid, idx) => {
				pw.serverStatus(idx, sid).then(res => {
					const sp = statusBadges[sid];
					if (!sp || !res) return;
					sp.textContent = res.status ? '✓' : '✕';
					sp.className = res.status ? 'pw-green' : 'pw-red';
				});
			});
			return E('div', {}, [ mapEl, logSection ]);
		});
	}
});
