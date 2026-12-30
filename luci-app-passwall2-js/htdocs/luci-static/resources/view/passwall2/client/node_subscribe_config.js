'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

return view.extend({
	load() {
		pw.loadCSS();
		this.sid = pw.getQueryParam('id');
		return Promise.all([
			uci.load('passwall2'),
			pw.getEnv(),
			pw.getValidNodes(),
			pw.getNetworkInfo()
		]);
	},

	render(data) {
		const sid = this.sid;
		if (!sid || !uci.get('passwall2', sid)) {
			window.location.href = pw.url('node_subscribe');
			return E('div');
		}
		const env = data[1] || {};
		const nodesTable = ((data[2] && data[2].nodes) || []).filter(n => n.node_type === 'normal');
		const netInfo = data[3] || {};
		const types = nodesHelper.getSubscribeTypeOptions(env);
		const weekOpts = nodesHelper.buildWeekModeOptions(true);
		const timeOpts = nodesHelper.buildTimeOptions();

		const m = new form.Map('passwall2');
		m.onSave = () => { uci.unset('passwall2', sid, 'md5'); };

		const s = m.section(form.NamedSection, sid, 'subscribe_list', _('Node Subscribe'));
		s.addremove = false;

		let o = s.option(form.Value, 'remark', _('Subscribe Remark'));
		o.rmempty = false;
		o.validate = (section, v) => {
			v = String(v || '').trim();
			if (!v) return _('Remark cannot be empty.');
			if (v.toLowerCase() === 'default') return _('This remark already exists, please change a new remark.');
			const dup = uci.sections('passwall2', 'subscribe_list').some(e => e['.name'] !== section && e.remark && e.remark.toLowerCase() === v.toLowerCase());
			if (dup) return _('This remark already exists, please change a new remark.');
			return true;
		};
		o.write = (section, v) => {
			const old = uci.get('passwall2', section, 'remark') || '';
			const trimmed = String(v || '').trim();
			if (old && old !== trimmed) nodesHelper.renameGroupReferences(old, trimmed);
			uci.set('passwall2', section, 'remark', trimmed);
		};

		o = s.option(widgets.PWTextValue, 'url', _('Subscribe URL'));
		o.rows = 5;
		o.rmempty = false;
		o.validate = (section, v) => String(v || '').trim() ? true : _('URL cannot be empty.');
		o.write = (section, v) => uci.set('passwall2', section, 'url', String(v || '').replace(/\s+/g, ''));

		o = s.option(form.ListValue, 'domain_resolver', _('Domain DNS Resolve'),
			_('If the node address is a domain name, this DNS will be used for resolution.') + '<br>' +
			_('Supports only Xray or Sing-box node types.') + '<br>' +
			'<span style="color:#fb6340;">' + _('Note: Auto tries to extract node DNS from Clash subscriptions. Disable skips extraction.') + '</span>');
		o.default = '';
		o.value('disable', _('Disable'));
		o.value('', _('Auto'));
		o.value('tcp', 'TCP');
		o.value('udp', 'UDP');
		o.value('https', 'DoH');

		o = s.option(form.Value, 'domain_resolver_dns', 'DNS');
		o.datatype = 'or(ipaddr,ipaddrport)';
		o.value('114.114.114.114'); o.value('223.5.5.5:53');
		o.default = '114.114.114.114';
		o.depends('domain_resolver', 'tcp');
		o.depends('domain_resolver', 'udp');

		o = s.option(form.Value, 'domain_resolver_dns_https', 'DNS');
		o.value('https://120.53.53.53/dns-query', 'DNSPod');
		o.value('https://223.5.5.5/dns-query', 'AliDNS');
		o.default = 'https://120.53.53.53/dns-query';
		o.depends('domain_resolver', 'https');

		o = s.option(form.ListValue, 'domain_strategy', _('Domain Strategy'), _('If is domain name, The requested domain name will be resolved to IP before connect.'));
		o.default = '';
		o.value('', _('Auto'));
		o.value('UseIPv4', _('IPv4 Only'));
		o.value('UseIPv6', _('IPv6 Only'));

		o = s.option(form.Flag, 'allowInsecure', _('allowInsecure'),
			_('Whether unsafe connections are allowed. When checked, Certificate validation will be skipped.') + '<br>' +
			_('Used when the node link does not include this parameter.'));
		o.default = '0'; o.rmempty = false;

		o = s.option(form.ListValue, 'filter_keyword_mode', _('Filter keyword Mode'));
		o.default = '5';
		o.value('0', _('Close'));
		o.value('1', _('Discard List'));
		o.value('2', _('Keep List'));
		o.value('3', _('Discard List,But Keep List First'));
		o.value('4', _('Keep List,But Discard List First'));
		o.value('5', _('Use global config'));

		o = s.option(form.DynamicList, 'filter_discard_list', _('Discard List'));
		[ '1', '3', '4' ].forEach(v => o.depends('filter_keyword_mode', v));

		o = s.option(form.DynamicList, 'filter_keep_list', _('Keep List'));
		[ '2', '3', '4' ].forEach(v => o.depends('filter_keyword_mode', v));

		[
			[ 'ss_type', 'Shadowsocks', types.ss ],
			[ 'trojan_type', 'Trojan', types.trojan ],
			[ 'vmess_type', 'VMess', types.vmess ],
			[ 'vless_type', 'VLESS', types.vless ],
			[ 'hysteria2_type', 'Hysteria2', types.hy2 ],
			[ 'other_type', _('Other'), types.other ]
		].forEach(([ opt, label, list ]) => {
			if (!list.length) return;
			o = s.option(form.ListValue, opt, _('%s Node Use Type').format(label));
			o.default = 'global';
			o.value('global', _('Use global config'));
			list.forEach(v => o.value(v));
		});

		if (types.hy2.length) {
			o = s.option(form.Value, 'hysteria_up_mbps', 'Hy/Hy2 ' + _('Max upload Mbps'));
			o.datatype = 'uinteger';
			o = s.option(form.Value, 'hysteria_down_mbps', 'Hy/Hy2 ' + _('Max download Mbps'));
			o.datatype = 'uinteger';
		}

		o = s.option(form.Flag, 'boot_update', _('Update Once on Boot'), _('Updates the subscription the first time runs automatically after each system boot.'));
		o.default = '0';

		o = s.option(form.ListValue, 'update_week_mode', _('Auto Update Mode'));
		weekOpts.forEach(([ k, l ]) => o.value(k, l));

		o = s.option(form.ListValue, 'update_time_mode', _('Update Time'));
		timeOpts.forEach(([ k, l ]) => o.value(k, l));
		o.default = '0:00';
		o.datatype = 'timehhmm';
		[ '0', '1', '2', '3', '4', '5', '6', '7' ].forEach(d => o.depends('update_week_mode', d));

		o = s.option(form.ListValue, 'update_interval_mode', _('Update Interval(hour)'));
		for (let t = 1; t <= 24; t++) o.value(String(t), t + ' ' + _('hour'));
		o.default = '2';
		o.depends('update_week_mode', '8');
		o.rmempty = true;

		o = s.option(form.ListValue, 'access_mode', _('Subscribe URL Access Method'));
		o.default = '';
		o.value('', _('Auto'));
		o.value('direct', _('Direct Connection'));
		o.value('proxy', _('Proxy'));

		o = s.option(form.Value, 'user_agent', _('User-Agent'));
		o.default = 'v2rayN/9.99';
		o.value('passwall2', 'PassWall2');
		o.value('v2rayN/9.99', 'v2rayN');
		o.value('clash.meta/v9.99.99', 'Clash.Meta');
		o.value('Shadowrocket/9999 CFNetwork/3896.100.1.2.1 Darwin/27.0.0 iPhone19,7', 'Shadowrocket');
		o.value('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0', 'Edge for Linux');
		o.value('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0', 'Edge for Windows');

		o = s.option(form.ListValue, 'chain_proxy', _('Chain Proxy'));
		o.value('', _('Close(Not use)'));
		o.value('1', _('Preproxy Node'));
		o.value('2', _('Landing Node'));
		o.value('3', _('Outbound Interface'));

		const chainDesc = _('Chained proxy works only with Xray or Sing-box nodes.<br>You can only use manual or imported nodes as chained nodes.') + '<br>' + _('Only support a layer of proxy.');
		const chainNodes = nodesHelper.buildGroupedItems(nodesTable, {
			filter: n => (n.type === 'Xray' || n.type === 'sing-box') && !n.chain_proxy && n.add_mode !== '2'
		});

		const pre = s.option(widgets.PWNodeListValue, 'preproxy_node', _('Preproxy Node'), chainDesc);
		pre.setItems(chainNodes);
		pre.depends('chain_proxy', '1');

		const land = s.option(widgets.PWNodeListValue, 'to_node', _('Landing Node'), chainDesc);
		land.setItems(chainNodes);
		land.depends('chain_proxy', '2');

		o = s.option(form.Value, 'outbound_iface', _('Outbound Interface'));
		o.depends('chain_proxy', '3');
		o.value('', _('All'));
		(netInfo.devices || []).forEach(d => o.value(d.name, d.label));

		o = s.option(form.Flag, 'hwid', _('Send HWID'),
			_('Some subscription providers may require a hardware identifier (HWID) for authentication.') + '<br>' +
			_('Enabling this option will send a hashed HWID when updating subscriptions.') + '<br>' +
			_('This may reveal limited hardware information. Enable only if you trust your provider.'));
		o.default = '0';

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('node_subscribe'); } }, '← ' + _('Back to Node Subscribe'))
		]);

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
