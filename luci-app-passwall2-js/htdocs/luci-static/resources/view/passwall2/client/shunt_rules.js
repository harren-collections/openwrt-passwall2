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
		return uci.load('passwall2');
	},

	render() {
		if (!this.sid || !uci.get('passwall2', this.sid)) {
			window.location.href = pw.url('rule');
			return E('div');
		}
		const sid = this.sid;
		const remarksLookup = new Set();
		uci.sections('passwall2', 'shunt_rules').forEach(r => {
			if (r['.name'] !== sid && r.remarks) remarksLookup.add(r.remarks);
		});
		const groups = nodesHelper.getShuntRuleGroups(sid);

		const m = new form.Map('passwall2');
		m.onSave = () => {
			uci.set('passwall2', '@global[0]', 'flush_set', '1');
		};

		const s = m.section(form.NamedSection, sid, 'shunt_rules', 'Sing-Box/Xray ' + _('Shunt Rule'));
		s.addremove = false;

		let o = s.option(form.Value, 'remarks', _('Remarks'));
		o.default = sid;
		o.rmempty = false;
		o.validate = (section, v) => {
			v = String(v || '').trim();
			if (!v) return _('Remark cannot be empty.');
			if (remarksLookup.has(v)) return _('This remark already exists, please change a new remark.');
			return true;
		};

		o = s.option(form.Value, 'group', _('Shunt Rule Group'));
		o.default = '';
		o.value('', _('default'));
		groups.forEach(g => o.value(g));
		o.write = (section, v) => {
			v = String(v || '').trim();
			const lower = v.toLowerCase();
			if (!lower || lower === 'default') uci.unset('passwall2', section, 'group');
			else {
				const hit = groups.find(g => g.toLowerCase() === lower);
				uci.set('passwall2', section, 'group', hit || v);
			}
		};

		o = s.option(form.MultiValue, 'protocol', _('Protocol'));
		[ 'http', 'tls', 'quic', 'bittorrent' ].forEach(v => o.value(v));
		o.widget = 'checkbox';

		o = s.option(form.MultiValue, 'inbound', _('Inbound Tag'));
		o.value('tproxy', _('Transparent proxy'));
		o.value('socks', 'Socks');
		o.widget = 'checkbox';

		o = s.option(form.ListValue, 'network', _('Network'));
		o.value('tcp,udp', 'TCP UDP');
		o.value('tcp', 'TCP');
		o.value('udp', 'UDP');

		o = s.option(form.DynamicList, 'source', _('Source'),
			'<ul><li>' + _('Example:') + '</li><li>' + _('IP') + ': 192.168.1.100</li><li>' + _('IP CIDR') + ': 192.168.1.0/24</li><li>' + _('GeoIP') + ': geoip:private</li></ul>');
		o.cfgvalue = (section) => {
			const v = uci.get('passwall2', section, 'source');
			if (Array.isArray(v)) return v;
			if (typeof v === 'string' && v.trim()) return v.trim().split(/\s+/);
			return [];
		};
		o.write = (section, v) => {
			const arr = Array.isArray(v) ? v : (v ? [ v ] : []);
			if (arr.length) uci.set('passwall2', section, 'source', arr.join(' '));
			else uci.unset('passwall2', section, 'source');
		};
		o.validate = (section, v) => {
			const arr = Array.isArray(v) ? v : (v ? [ v ] : []);
			for (const item of arr) {
				if (!item) continue;
				if (item.startsWith('geoip:')) continue;
				if (!val.isIPv4Mask(item)) return _('Not true format, please re-enter!') + ' ' + item;
			}
			return true;
		};

		o = s.option(form.Value, 'port', _('Port'));

		o = s.option(widgets.PWTextValue, 'domain_list', _('Domain'),
			'<ul>' +
			'<li>' + _("Plaintext: If this string matches any part of the targeting domain, this rule takes effect. Example: rule 'sina.com' matches targeting domain 'sina.com', 'sina.com.cn' and 'www.sina.com', but not 'sina.cn'.") + '</li>' +
			'<li>' + _("Regular expression: Beginning with 'regexp:', the rest is a regular expression. When the regexp matches targeting domain, this rule takes effect.") + '</li>' +
			'<li>' + _("Subdomain (recommended): Beginning with 'domain:' and the rest is a domain.") + '</li>' +
			'<li>' + _("Full domain: Beginning with 'full:' and the rest is a domain.") + '</li>' +
			'<li>' + _("Pre-defined domain list: Beginning with 'geosite:' and the rest is a name, such as geosite:google or geosite:cn.") + '</li>' +
			'<li>Xray: <code>ext:iran.dat:all</code></li>' +
			'<li>' + _("Sing-Box rule-set: Beginning with 'rule-set:remote:' or 'rule-set:local:'") + '</li>' +
			'<li>' + _('Annotation: Beginning with #') + '</li></ul>');
		o.rows = 10; o.wrap = 'off';
		o.validate = (section, v) => val.validateDomainList(v);

		o = s.option(widgets.PWTextValue, 'ip_list', 'IP',
			'<ul>' +
			'<li>' + _("IP: such as '127.0.0.1'.") + '</li>' +
			'<li>' + _("CIDR: such as '127.0.0.0/8'.") + '</li>' +
			'<li>' + _("GeoIP: such as 'geoip:cn'. It begins with geoip: (lower case) and followed by two letter of country code.") + '</li>' +
			'<li>' + _("Sing-Box rule-set: Beginning with 'rule-set:remote:' or 'rule-set:local:'") + '</li>' +
			'<li>' + _('Annotation: Beginning with #') + '</li></ul>');
		o.rows = 10; o.wrap = 'off';
		o.validate = (section, v) => val.validateIPList(v);

		o = s.option(form.Flag, 'invert', 'invert', _('Invert match result.') + ' ' + _('Only support Sing-Box.'));

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', {
				type: 'button',
				class: 'btn cbi-button',
				click() { window.location.href = pw.url('rule'); }
			}, '← ' + _('Back to Rule Manage'))
		]);

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
