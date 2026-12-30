'use strict';
'require view';
'require form';
'require uci';
'require poll';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getValidNodes(),
			pw.getNetworkInfo()
		]);
	},

	render(data) {
		const validRes = data[1] || {};
		const netInfo = data[2] || {};
		const nodesTable = (validRes.nodes || []).filter(n => n.node_type === 'normal');
		const m = new form.Map('passwall2');
		const s = m.section(form.NamedSection, '@global_haproxy[0]', 'global_haproxy', _('Basic Settings'));

		const statusEl = E('div', { style: 'margin-bottom:0.5rem;' });
		const haproxyEnable = uci.get('passwall2', '@global_haproxy[0]', 'balancing_enable') === '1';
		const consolePort = uci.get('passwall2', '@global_haproxy[0]', 'console_port') || '';
		if (haproxyEnable && consolePort) {
			poll.add(() => pw.haproxyStatus().then(res => {
				statusEl.innerHTML = '';
				if (res && res.status) {
					statusEl.appendChild(E('button', {
						type: 'button',
						class: 'btn cbi-button cbi-button-apply',
						click() { window.open('http://' + window.location.hostname + ':' + consolePort, '_blank'); }
					}, _('Enter interface')));
				}
			}), 5);
		}
		const stOpt = s.option(form.DummyValue, '_status');
		stOpt.renderWidget = () => statusEl;

		let o = s.option(form.Flag, 'balancing_enable', _('Enable Load Balancing'));
		o.rmempty = false; o.default = '0';

		o = s.option(form.Flag, 'console_auth', _('Console Login Auth'));
		o.default = '0'; o.depends('balancing_enable', '1');

		o = s.option(form.Value, 'console_user', _('Console Username'));
		o.default = ''; o.depends('console_auth', '1');

		o = s.option(form.Value, 'console_password', _('Console Password'));
		o.password = true; o.default = ''; o.depends('console_auth', '1');

		o = s.option(form.Value, 'console_port', _('Console Port'), _('In the browser input routing IP plus port access, such as:192.168.1.1:1188'));
		o.datatype = 'port'; o.default = '1188'; o.depends('balancing_enable', '1');

		o = s.option(form.Flag, 'bind_local', _('Haproxy Port') + ' ' + _('Bind Local'), _('When selected, it can only be accessed localhost.'));
		o.default = '0'; o.depends('balancing_enable', '1');

		o = s.option(form.ListValue, 'balancingStrategy', _('Balancing Strategy'));
		o.value('roundrobin', 'roundRobin');
		o.value('random', 'random');
		o.value('leastconn', 'leastConn');
		o.value('source', 'source');
		o.default = 'roundrobin'; o.depends('balancing_enable', '1');

		o = s.option(form.ListValue, 'health_check_type', _('Health Check Type'));
		o.default = 'script_logic';
		o.value('tcp', 'TCP');
		o.value('script_logic', _('URL Test') + ' (passwall2 ' + _('Inner implement') + ')');
		o.depends('balancing_enable', '1');

		o = s.option(form.Value, 'health_probe_url', _('Probe URL'), _('The URL used to detect the connection status.'));
		nodesHelper.getProbeUrls().forEach(([ k, l ]) => o.value(k, l));
		o.default = 'https://www.google.com/generate_204';
		o.depends('health_check_type', 'script_logic');

		o = s.option(form.Value, 'health_check_inter', _('Health Check Inter'), _('Units:seconds') + ' ( ≥ 20s )');
		o.datatype = 'min(20)'; o.default = '60'; o.depends('balancing_enable', '1');

		o = s.option(form.DummyValue, '_hc_tips', ' ');
		o.rawhtml = true;
		o.depends('health_check_type', 'script_logic');
		o.cfgvalue = () => '<span style="color:#fb6340;">' + _('When the URL test is used, the load balancing node will be converted into a Socks node. when node list set customizing, must be a Socks node, otherwise the health check will be invalid.') + '</span>';

		const s2 = m.section(form.TableSection, 'haproxy_config', _('Node List'),
			'<span style="color:#fb6340;">' +
			_('Add a node, Export Of Multi WAN Only support Multi Wan. Load specific gravity range 1-256. Multiple primary servers can be load balanced, standby will only be enabled when the primary server is offline! Multiple groups can be set, Haproxy port same one for each group.') + '<br>' +
			_('Note that the node configuration parameters for load balancing must be consistent when use TCP health check type, otherwise it cannot be used normally!') + '</span>');
		s2.anonymous = true;
		s2.addremove = true;
		s2.sortable = true;
		s2.handleAdd = () => {
			const existing = uci.sections('passwall2', 'haproxy_config');
			const lastPort = existing.length ? (existing[existing.length - 1].haproxy_port || '1181') : '1181';
			const uid = 'haproxy_' + pw.genRandomChar(5);
			uci.add('passwall2', 'haproxy_config', uid);
			uci.set('passwall2', uid, 'enabled', '1');
			uci.set('passwall2', uid, 'haproxy_port', lastPort);
			uci.set('passwall2', uid, 'lbweight', '5');
			uci.set('passwall2', uid, 'export', '0');
			uci.set('passwall2', uid, 'backup', '0');
			return m.save().then(() => window.location.reload());
		};

		o = s2.option(form.Flag, 'enabled', _('Enable'));
		o.default = '1'; o.rmempty = false;

		const lbItems = nodesHelper.buildGroupedItems(nodesTable);
		const lbss = s2.option(widgets.PWNodeValue, 'lbss', _('Node Address'));
		lbss.setItems(lbItems);
		lbss.rmempty = false;
		lbss.validate = (sid, v) => {
			if (!v) return _('Node address cannot be empty.');
			const sec = uci.get('passwall2', v);
			if (sec && sec['.type'] === 'nodes') return true;
			if (val.isHostPort(v) || val.isIPv6AddrPort(v)) return true;
			return _('Not valid IP format, please re-enter!') + ' (IP:Port)';
		};

		o = s2.option(form.Value, 'haproxy_port', _('Haproxy Port'));
		o.datatype = 'port'; o.default = '1181'; o.rmempty = false;

		o = s2.option(form.Value, 'lbweight', _('Node Weight'));
		o.datatype = 'min(1)'; o.default = '5'; o.rmempty = false;

		o = s2.option(form.ListValue, 'export', _('Export Of Multi WAN'));
		o.value('0', _('Auto'));
		(netInfo.networks || []).forEach(n => o.value(n, n));
		o.default = '0'; o.rmempty = false;

		o = s2.option(form.ListValue, 'backup', _('Mode'));
		o.value('0', _('Primary'));
		o.value('1', _('Standby'));
		o.rmempty = false;

		return m.render();
	}
});
