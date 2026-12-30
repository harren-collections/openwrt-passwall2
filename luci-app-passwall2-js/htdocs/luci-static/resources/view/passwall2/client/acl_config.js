'use strict';
'require view';
'require form';
'require uci';
'require passwall2.rpc as pw';
'require passwall2.validators as val';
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
			window.location.href = pw.url('acl');
			return E('div');
		}
		const env = data[1] || {};
		const validRes = data[2] || {};
		const netInfo = data[3] || {};
		const nodesTable = validRes.nodes || [];
		const nodeList = validRes.node_list || {};
		const normalIds = {};
		(nodeList.normal_list || []).forEach(n => { normalIds[n.id] = true; });
		const shuntIds = new Set((nodeList.shunt_list || []).map(n => n.id));

		const previewNode = pw.getQueryParam('pw_node');
		const hasPreviewNode = !!(previewNode && shuntIds.has(previewNode));
		const activeNodeId = hasPreviewNode ? previewNode : (uci.get('passwall2', sid, 'node') || '');
		const activeNode = activeNodeId ? (uci.get('passwall2', activeNodeId) || {}) : {};
		const isShunt = activeNode.protocol === '_shunt';
		const isSingbox = activeNode.type === 'sing-box';
		const previewGroup = pw.getQueryParam('pw_shunt_group');
		const globalNodeId = uci.get('passwall2', '@global[0]', 'node') || '';
		const globalNodeName = globalNodeId ? nodesHelper.getNodeRemarks(uci.get('passwall2', globalNodeId)) : '';

		const portTransform = (v) => String(v || '').replace(/-/g, ':');

		const m = new form.Map('passwall2');
		const origSave = m.save;
		m.save = function() {
			return origSave.apply(this, arguments).then(res => {
				pw.replaceQueryParams({ pw_node: null, pw_shunt_group: null });
				return res;
			});
		};
		let renderedMapEl = null;
		const setShuntTabVisible = (visible) => {
			if (!renderedMapEl) return;
			renderedMapEl.querySelectorAll('[data-tab="Shunt"]').forEach(el => {
				el.style.display = visible ? '' : 'none';
			});
		};
		const s = m.section(form.NamedSection, sid, 'acl_rule', _('ACLs'));
		s.addremove = false;

		s.tab('Main', _('Main'));
		if (isShunt) s.tab('Shunt', _('Shunt Rule'));
		s.tab('Proxy', _('Proxy'));
		s.tab('DNS', _('DNS'));
		s.tab('Log', _('Log'));

		let o = s.taboption('Main', form.Flag, 'enabled', _('Enable'));
		o.default = '1'; o.rmempty = false;

		o = s.taboption('Main', form.Value, 'remarks', _('Remarks'));
		o.default = sid; o.rmempty = false;

		o = s.taboption('Main', form.Value, 'interface', _('Source Interface'));
		o.value('', _('All'));
		(netInfo.devices || []).forEach(d => o.value(d.name, d.label));
		o.validate = (section, v) => {
			if (!v || /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(v)) return true;
			return _('Invalid interface name');
		};

		o = s.taboption('Main', form.DynamicList, 'sources', _('Source'),
			'<ul><li>' + _('Example:') + '</li>' +
			'<li>' + _('MAC') + ': 00:00:00:FF:FF:FF</li>' +
			'<li>' + _('IP') + ': 192.168.1.100</li>' +
			'<li>' + _('IP CIDR') + ': 192.168.1.0/24</li>' +
			'<li>' + _('IP range') + ': 192.168.1.100-192.168.1.200</li>' +
			'<li>' + _('IPSet') + ': ipset:lanlist</li></ul>');
		(netInfo.mac_hints || []).forEach(h => o.value(h.mac, h.mac + ' (' + h.ip + ')'));
		o.validate = (section, v) => {
			const arr = Array.isArray(v) ? v : (v ? [ v ] : []);
			for (const item of arr) {
				if (!item) continue;
				if (item.startsWith('ipset:') && item.length > 6) continue;
				if (val.isMAC(item) || val.isIPv4Mask(item) || val.isIPRange(item)) continue;
				return _('Not true format, please re-enter!') + ' ' + item;
			}
			return true;
		};

		o = s.taboption('Main', form.ListValue, 'mode', _('Mode'));
		o.value('0', _('No Proxy'));
		o.value('1', _('Proxy'));
		o.value('2', _('Proxy') + ' ' + _('Use global config') + (globalNodeName ? '(' + globalNodeName + ')' : ''));
		if (hasPreviewNode) {
			o.cfgvalue = () => '1';
			o.forcewrite = true;
		}

		const nodeOpt = s.taboption('Main', widgets.PWNodeListValue, 'node', _('Node'));
		nodeOpt.setItems(nodesHelper.buildGroupedItems(nodesTable));
		nodeOpt.depends('mode', '1');
		nodeOpt.showEdit = true;
		nodeOpt.cfgvalue = () => activeNodeId;
		if (hasPreviewNode) nodeOpt.forcewrite = true;
		nodeOpt.onNodeChange = (newVal) => {
			if (shuntIds.has(newVal) && newVal !== activeNodeId) {
				pw.go('acl_config', { id: sid, pw_node: newVal });
			} else if (isShunt) {
				setShuntTabVisible(newVal === activeNodeId);
			}
		};

		if (isShunt) {
			widgets.buildShuntOptions({
				s,
				tab: 'Shunt',
				nodeId: activeNodeId,
				shuntGroup: previewGroup !== null ? previewGroup : undefined,
				env,
				nodesList: nodeList,
				normalIds,
				onGroupChange(newGrp) {
					pw.go('acl_config', { id: sid, pw_node: activeNodeId, pw_shunt_group: newGrp });
				}
			});
		}

		// Proxy tab
		o = s.taboption('Proxy', form.Value, 'tcp_no_redir_ports', _('TCP No Redir Ports'));
		o.value('', _('No patterns are used')); o.value('1:65535', _('All'));
		o.depends('mode', '1'); o.depends('mode', '2');
		o.write = (section, v) => uci.set('passwall2', section, 'tcp_no_redir_ports', portTransform(v));

		o = s.taboption('Proxy', form.Value, 'udp_no_redir_ports', _('UDP No Redir Ports'));
		o.value('', _('No patterns are used')); o.value('1:65535', _('All'));
		o.depends('mode', '1'); o.depends('mode', '2');
		o.write = (section, v) => uci.set('passwall2', section, 'udp_no_redir_ports', portTransform(v));

		o = s.taboption('Proxy', form.Value, 'tcp_redir_ports', _('TCP Redir Ports'));
		o.value('1:65535', _('All'));
		o.value('22,25,53,80,143,443,465,587,853,873,993,995,5222,8080,8443,9418', _('Common Use'));
		o.value('80,443', '80,443');
		o.default = '1:65535';
		o.depends('mode', '1'); o.depends('mode', '2');
		o.write = (section, v) => uci.set('passwall2', section, 'tcp_redir_ports', portTransform(v));

		o = s.taboption('Proxy', form.Value, 'udp_redir_ports', _('UDP Redir Ports'));
		o.value('1:65535', _('All')); o.default = '1:65535';
		o.depends('mode', '1'); o.depends('mode', '2');
		o.write = (section, v) => uci.set('passwall2', section, 'udp_redir_ports', portTransform(v));

		o = s.taboption('Proxy', form.DummyValue, '_tips', ' ');
		o.rawhtml = true;
		o.depends('mode', '1'); o.depends('mode', '2');
		o.cfgvalue = () => '<span style="color:#fb6340;">' + _('The port settings support single ports and ranges.<br>Separate multiple ports with commas (,).<br>Example: 21,80,443,1000:2000.') + '</span>';

		// DNS tab
		o = s.taboption('DNS', form.ListValue, 'direct_dns_query_strategy', _('Direct Query Strategy'));
		o.default = 'UseIP';
		[ 'UseIP', 'UseIPv4', 'UseIPv6' ].forEach(v => o.value(v));
		o.depends('mode', '1');

		o = s.taboption('DNS', form.ListValue, 'remote_dns_protocol', _('Remote DNS Protocol'));
		o.value('tcp', 'TCP'); o.value('doh', 'DoH'); o.value('udp', 'UDP');
		if (isSingbox) { o.value('tls', 'TLS(DoT)'); o.value('quic', 'QUIC(DoQ)'); o.value('http3', 'HTTP3(DoH3)'); }
		o.depends('mode', '1');

		o = s.taboption('DNS', form.Value, 'remote_dns', _('Remote DNS'));
		o.datatype = 'or(ipaddr,ipaddrport(1))'; o.default = '1.1.1.1';
		o.value('1.1.1.1', '1.1.1.1 (CloudFlare)'); o.value('1.1.1.2', '1.1.1.2 (CloudFlare-Security)');
		o.value('8.8.4.4', '8.8.4.4 (Google)'); o.value('8.8.8.8', '8.8.8.8 (Google)');
		o.value('9.9.9.9', '9.9.9.9 (Quad9-Recommended)'); o.value('149.112.112.112', '149.112.112.112 (Quad9-Recommended)');
		o.value('208.67.220.220', '208.67.220.220 (OpenDNS)'); o.value('208.67.222.222', '208.67.222.222 (OpenDNS)');
		[ 'tcp', 'udp', 'quic', 'tls' ].forEach(p => o.depends({ mode: '1', remote_dns_protocol: p }));

		o = s.taboption('DNS', form.Value, 'remote_dns_doh', _('Remote DNS DoH'));
		o.value('https://1.1.1.1/dns-query', 'CloudFlare'); o.value('https://1.1.1.2/dns-query', 'CloudFlare-Security');
		o.value('https://8.8.4.4/dns-query', 'Google 8844'); o.value('https://8.8.8.8/dns-query', 'Google 8888');
		o.value('https://9.9.9.9/dns-query', 'Quad9-Recommended 9.9.9.9'); o.value('https://149.112.112.112/dns-query', 'Quad9-Recommended 149.112.112.112');
		o.value('https://208.67.222.222/dns-query', 'OpenDNS'); o.value('https://dns.adguard.com/dns-query,94.140.14.14', 'AdGuard');
		o.value('https://doh.libredns.gr/dns-query,116.202.176.26', 'LibreDNS'); o.value('https://doh.libredns.gr/ads,116.202.176.26', 'LibreDNS (No Ads)');
		o.default = 'https://1.1.1.1/dns-query';
		o.validate = (section, v) => val.validateDoH(v, false);
		o.depends({ mode: '1', remote_dns_protocol: 'doh' });
		o.depends({ mode: '1', remote_dns_protocol: 'http3' });

		o = s.taboption('DNS', form.Value, 'remote_dns_client_ip', _('Remote DNS EDNS Client Subnet'),
			_('Notify the DNS server when the DNS query is notified, the location of the client (cannot be a private IP address).'));
		o.datatype = 'ipaddr'; o.depends('mode', '1');

		o = s.taboption('DNS', form.ListValue, 'remote_dns_detour', _('Remote DNS Outbound'));
		o.default = 'remote'; o.value('remote', _('Remote')); o.value('direct', _('Direct'));
		o.depends('mode', '1');

		if (!isShunt) {
			o = s.taboption('DNS', form.Flag, 'remote_fakedns', 'FakeDNS', _('Use FakeDNS work in the domain that proxy.'));
			o.default = '0'; o.rmempty = false; o.depends('mode', '1');
		}

		o = s.taboption('DNS', form.ListValue, 'remote_dns_query_strategy', _('Remote Query Strategy'));
		o.default = 'UseIPv4';
		[ 'UseIP', 'UseIPv4', 'UseIPv6' ].forEach(v => o.value(v));
		o.depends('mode', '1');

		if (isSingbox) {
			o = s.taboption('DNS', form.Value, 'remote_rewrite_ttl', _('Remote DNS') + ' TTL');
			o.datatype = 'min(1)'; o.default = '30'; o.depends('mode', '1');
		}

		o = s.taboption('DNS', form.ListValue, 'dns_hosts_mode', _('Domain Override'));
		o.value('default', _('Use global config'));
		o.value('disable', _('No patterns are used'));
		o.value('custom', _('-- custom --'));
		o.depends('mode', '1');

		o = s.taboption('DNS', widgets.PWTextValue, 'dns_hosts', _('Domain Override'));
		o.rows = 5; o.wrap = 'off';
		o.depends('dns_hosts_mode', 'custom');

		// Log tab
		o = s.taboption('Log', form.Flag, 'log', _('Enable Node Log'));
		o.depends('mode', '1');

		o = s.taboption('Log', form.ListValue, 'loglevel', _('Log Level'));
		o.default = 'warn';
		o.value('debug', 'Debug'); o.value('info', 'Info'); o.value('warn', 'Warning'); o.value('error', 'Error');
		o.depends('log', '1');

		o = s.taboption('Log', form.DummyValue, '_acl_log', _('Log File'));
		o.depends('log', '1');
		o.renderWidget = () => E('div', { class: 'pw-btn-row' }, [
			E('code', {}, (env.tmp_path || '/tmp/etc/passwall2') + '/acl/' + sid + '.log'),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click: () => pw.openLogViewer('redir', sid)
			}, _('View Log'))
		]);

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('acl'); } }, '← ' + _('Back to Access control'))
		]);

		return m.render().then(el => {
			renderedMapEl = el;
			const nodeLbl = el.querySelector('[id^="cbi-passwall2-"][id$="-node"] > label.cbi-value-title');
			if (nodeLbl) nodeLbl.style.color = '#fb6340';
			return E('div', {}, [ backBtn, el ]);
		});
	}
});
