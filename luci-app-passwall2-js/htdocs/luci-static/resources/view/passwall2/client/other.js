'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
'require passwall2.nodes as nodesHelper';
'require passwall2.widgets as widgets';

const DIRECT_IP_PATH = '/usr/share/passwall2/direct_ip';
const DOMAINS_EXCLUDED_PATH = '/usr/share/passwall2/domains_excluded';

return view.extend({
	load() {
		pw.loadCSS();
		return Promise.all([
			uci.load('passwall2'),
			pw.getEnv(),
			pw.getNetworkInfo(),
			pw.readFile(DIRECT_IP_PATH),
			pw.readFile(DOMAINS_EXCLUDED_PATH)
		]);
	},

	render(data) {
		const env = data[1] || {};
		const netInfo = data[2] || {};
		const directIpContent = (data[3] && data[3].content) || '';
		const excludedDomainsContent = (data[4] && data[4].content) || '';
		const weekOpts = nodesHelper.buildWeekModeOptions(false);
		const weekOptsLoop = nodesHelper.buildWeekModeOptions(true);
		const timeOpts = nodesHelper.buildTimeOptions();

		const portTransform = (sid, v) => String(v || '').replace(/-/g, ':');

		const m = new form.Map('passwall2');

		// Delay Settings
		const sDelay = m.section(form.NamedSection, '@global_delay[0]', 'global_delay', _('Delay Settings'));
		let o = sDelay.option(form.Flag, 'start_daemon', _('Open and close Daemon'));
		o.default = '1'; o.rmempty = false;

		o = sDelay.option(form.Value, 'start_delay', _('Delay Start'), _('Units:seconds'));
		o.default = '1'; o.rmempty = true;

		[ 'stop', 'start', 'restart' ].forEach(mode => {
			o = sDelay.option(form.ListValue, mode + '_week_mode', _(mode + ' automatically mode'));
			(mode === 'restart' ? weekOptsLoop : weekOpts).forEach(([ k, l ]) => o.value(k, l));

			o = sDelay.option(form.ListValue, mode + '_time_mode', _(mode + ' Time'));
			timeOpts.forEach(([ k, l ]) => o.value(k, l));
			o.default = '0:00';
			o.datatype = 'timehhmm';
			[ '0', '1', '2', '3', '4', '5', '6', '7' ].forEach(d => o.depends(mode + '_week_mode', d));

			o = sDelay.option(form.ListValue, mode + '_interval_mode', _(mode + ' Interval(Hour)'));
			for (let t = 1; t <= 24; t++) o.value(String(t), t + ' ' + _('Hour'));
			o.default = '2';
			o.depends(mode + '_week_mode', '8');
		});

		// Forwarding Settings
		const sFwd = m.section(form.NamedSection, '@global_forwarding[0]', 'global_forwarding', _('Forwarding Settings'));

		o = sFwd.option(form.Value, 'tcp_no_redir_ports', _('TCP No Redir Ports'));
		o.value('', _('No patterns are used'));
		o.value('1:65535', _('All'));
		o.write = (sid, v) => uci.set('passwall2', sid, 'tcp_no_redir_ports', portTransform(sid, v));

		o = sFwd.option(form.Value, 'udp_no_redir_ports', _('UDP No Redir Ports'),
			'<span style="color:#fb6340;">' + _("Fill in the ports you don't want to be forwarded by the agent, with the highest priority.") + '</span>');
		o.value('', _('No patterns are used'));
		o.value('1:65535', _('All'));
		o.write = (sid, v) => uci.set('passwall2', sid, 'udp_no_redir_ports', portTransform(sid, v));

		o = sFwd.option(form.Value, 'tcp_redir_ports', _('TCP Redir Ports'));
		o.value('1:65535', _('All'));
		o.value('22,25,53,80,143,443,465,587,853,873,993,995,5222,8080,8443,9418', _('Common Use'));
		o.value('80,443', _('Only Web'));
		o.default = '1:65535';
		o.write = (sid, v) => uci.set('passwall2', sid, 'tcp_redir_ports', portTransform(sid, v));

		o = sFwd.option(form.Value, 'udp_redir_ports', _('UDP Redir Ports'));
		o.value('1:65535', _('All'));
		o.default = '1:65535';
		o.write = (sid, v) => uci.set('passwall2', sid, 'udp_redir_ports', portTransform(sid, v));

		o = sFwd.option(form.DummyValue, '_port_tips', ' ');
		o.rawhtml = true;
		o.cfgvalue = () => '<span style="color:#fb6340;">' + _('The port settings support single ports and ranges.<br>Separate multiple ports with commas (,).<br>Example: 21,80,443,1000:2000.') + '</span>';

		o = sFwd.option(form.ListValue, 'prefer_nft', _('Prefer firewall tools'));
		o.default = '1';
		o.value('0', 'Iptables');
		o.value('1', 'Nftables');

		if (env.has_tproxy) {
			o = sFwd.option(form.ListValue, 'tcp_proxy_way', _('TCP Proxy Way'));
			o.default = 'redirect';
			o.value('redirect', 'REDIRECT');
			o.value('tproxy', 'TPROXY');
			o.depends('ipv6_tproxy', '0');

			o = sFwd.option(form.ListValue, '_tcp_proxy_way_v6', _('TCP Proxy Way'));
			o.default = 'tproxy';
			o.value('tproxy', 'TPROXY');
			o.depends('ipv6_tproxy', '1');
			o.write = (sid, v) => uci.set('passwall2', sid, 'tcp_proxy_way', v);

			if (env.has_ipv6_tproxy) {
				o = sFwd.option(form.Flag, 'ipv6_tproxy', _('IPv6 TProxy'),
					'<span style="color:#fb6340;">' + _('Experimental feature. Make sure that your node supports IPv6.') + '</span>');
				o.default = '0'; o.rmempty = false;
			}
		}

		o = sFwd.option(form.Flag, 'accept_icmp', _('Hijacking ICMP (PING)'));
		o.default = '0';

		o = sFwd.option(form.Flag, 'accept_icmpv6', _('Hijacking ICMPv6 (IPv6 PING)'));
		o.default = '0';
		o.depends('ipv6_tproxy', '1');

		o = sFwd.option(widgets.PWTextValue, '_direct_ip', _('Direct IP List'),
			'<span style="color:#fb6340;">' + _('These had been joined ip addresses will connect directly (not entering the core).') + '</span>');
		o.rows = 15; o.wrap = 'off';
		o.cfgvalue = () => directIpContent;
		o.validate = (sid, v) => val.validateDirectIPList(v);
		o.write = (sid, v) => pw.writeFile(DIRECT_IP_PATH, val.cleanText(v));
		o.remove = () => pw.writeFile(DIRECT_IP_PATH, '');

		if ((netInfo.users || []).length > 0) {
			o = sFwd.option(form.MultiValue, 'direct_users', _('Direct User'),
				'<span style="color:#fb6340;">' + _('The specified users will connect directly (not entering the core).') + '</span>');
			netInfo.users.forEach(u => o.value(u));
		}

		if ((netInfo.groups || []).length > 0) {
			o = sFwd.option(form.MultiValue, 'direct_groups', _('Direct Group'),
				'<span style="color:#fb6340;">' + _('The specified groups will connect directly (not entering the core).') + '</span>');
			netInfo.groups.forEach(g => o.value(g));
		}

		// Xray Settings
		if (env.has_xray) {
			const sXray = m.section(form.NamedSection, '@global_xray[0]', 'global_xray', 'Xray ' + _('Settings'));

			o = sXray.option(form.Flag, 'fragment', _('Fragment'), _('TCP fragments, which can deceive the censorship system in some cases, such as bypassing SNI blacklists.'));
			o.default = '0';

			o = sXray.option(form.ListValue, 'fragment_packets', _('Fragment Packets'), _(' "1-3" is for segmentation at TCP layer, applying to the beginning 1 to 3 data writes by the client. "tlshello" is for TLS client hello packet fragmentation.'));
			o.default = 'tlshello';
			[ 'tlshello', '1-1', '1-2', '1-3', '1-5' ].forEach(v => o.value(v));
			o.depends('fragment', '1');

			o = sXray.option(form.Value, 'fragment_lengths', _('Fragment Length'), _('Fragmented packet length (byte)'));
			o.default = '3-5,6-8,10-20'; o.depends('fragment', '1');

			o = sXray.option(form.Value, 'fragment_delays', _('Fragment Delay'), _('Fragmentation interval (ms)'));
			o.default = '10-20'; o.depends('fragment', '1');

			o = sXray.option(form.Value, 'fragment_maxSplit', _('Max Split'), _('Limit the maximum number of splits.'));
			o.datatype = 'or(uinteger,portrange)';
			o.default = '3-6'; o.depends('fragment', '1');

			o = sXray.option(form.Flag, 'noise', _('Noise'), _('UDP noise, Under some circumstances it can bypass some UDP based protocol restrictions.'));
			o.default = '0';

			o = sXray.option(form.Flag, 'sniffing_override_dest', _('Override the connection destination address'),
				_('Override the connection destination address with the sniffed domain.<br />Otherwise use sniffed domain for routing only.<br />If using shunt nodes, configure the domain shunt rules correctly.'));
			o.default = '0';

			o = sXray.option(widgets.PWTextValue, '_excluded_domains', _('Excluded Domains'), _('If the traffic sniffing result is in this list, the destination address will not be overridden.'));
			o.rows = 15; o.wrap = 'off';
			o.depends('sniffing_override_dest', '1');
			o.cfgvalue = () => excludedDomainsContent;
			o.write = (sid, v) => pw.writeFile(DOMAINS_EXCLUDED_PATH, String(v || '').replace(/\r\n/g, '\n'));

			o = sXray.option(form.Value, 'buffer_size', _('Buffer Size'), _('Buffer size for every connection (kB)'));
			o.datatype = 'uinteger';

			const sNoise = m.section(form.TableSection, 'xray_noise_packets', _('Xray Noise Packets'),
				'<span style="color:#fb6340;">' + _('To send noise packets, select "Noise" in Xray Settings.') + '</span>');
			sNoise.anonymous = true;
			sNoise.addremove = true;
			sNoise.sortable = true;
			sNoise.handleAdd = () => {
				const uid = 'xray_noise_' + pw.genRandomChar(5);
				uci.add('passwall2', 'xray_noise_packets', uid);
				uci.set('passwall2', uid, 'enabled', '1');
				return m.save().then(() => window.location.reload());
			};

			o = sNoise.option(form.Flag, 'enabled', _('Enable'));
			o.default = '1'; o.rmempty = false;

			o = sNoise.option(form.ListValue, 'type', _('Type'));
			[ 'rand', 'array', 'str', 'hex', 'base64' ].forEach(v => o.value(v));

			o = sNoise.option(form.Value, 'packet', _('Packet | Rand Length'));
			o.datatype = 'minlength(1)'; o.rmempty = false;

			o = sNoise.option(form.Value, 'delay', _('Delay (ms)'));
			o.datatype = 'or(uinteger,portrange)'; o.rmempty = false;
		}

		// Sing-Box Settings
		if (env.has_singbox) {
			const sSb = m.section(form.NamedSection, '@global_singbox[0]', 'global_singbox', 'Sing-Box ' + _('Settings'));
			o = sSb.option(form.Flag, 'record_fragment', 'TLS Record ' + _('Fragment'),
				_('Split handshake data into multiple TLS records for better censorship evasion. Low overhead. Recommended to enable first.'));
			o.default = '0';
			o = sSb.option(form.Flag, 'fragment', 'TLS TCP ' + _('Fragment'),
				_('Split handshake into multiple TCP segments. Enhances obfuscation. May increase delay. Use only if needed.'));
			o.default = '0';
		}

		return m.render();
	}
});
