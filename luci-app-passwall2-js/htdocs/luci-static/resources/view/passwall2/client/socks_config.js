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
			pw.getEnv([ this.sid ]),
			pw.getValidNodes()
		]);
	},

	render(data) {
		const sid = this.sid;
		if (!sid || !uci.get('passwall2', sid)) {
			window.location.href = pw.url('settings');
			return E('div');
		}
		const env = data[1] || {};
		const nodesTable = (data[2] && data[2].nodes) || [];

		const m = new form.Map('passwall2');
		const s = m.section(form.NamedSection, sid, 'socks', _('Socks Config'));
		s.addremove = false;

		let o = s.option(form.Flag, 'enabled', _('Enable'));
		o.default = '1'; o.rmempty = false;

		let autoSwitchTip = '';
		const currentId = (env.cache_vars || {})[sid];
		if (currentId && uci.get('passwall2', sid, 'enable_autoswitch') === '1') {
			const cn = uci.get('passwall2', currentId);
			if (cn) {
				autoSwitchTip = _('Current node: %s').format(
					'<a href="' + pw.url('node_config', { id: currentId }) + '">' + nodesHelper.getNodeRemarks(cn) + '</a>'
				);
			}
		}

		const sNode = s.option(widgets.PWNodeListValue, 'node', _('Node'), autoSwitchTip || undefined);
		sNode.setItems(nodesHelper.buildGroupedItems(nodesTable));

		o = s.option(form.Flag, 'bind_local', _('Bind Local'), _('When selected, it can only be accessed localhost.'));
		o.default = '0';

		const socksSecs = uci.sections('passwall2', 'socks');
		const idx = Math.max(1, socksSecs.findIndex(x => x['.name'] === sid) + 1);

		o = s.option(form.Value, 'port', 'Socks ' + _('Listen Port'));
		o.default = String(idx + 1080);
		o.datatype = 'port';
		o.rmempty = false;

		if (env.has_singbox || env.has_xray) {
			o = s.option(form.Value, 'http_port', 'HTTP ' + _('Listen Port') + ' ' + _('0 is not use'));
			o.default = '0'; o.datatype = 'port';
		}

		o = s.option(form.Flag, 'log', _('Enable') + ' ' + _('Log'));
		o.default = '1'; o.rmempty = false;

		o = s.option(form.DummyValue, '_log', _('Log File'));
		o.depends('log', '1');
		o.renderWidget = () => E('div', { class: 'pw-btn-row' }, [
			E('code', {}, (env.tmp_path || '/tmp/etc/passwall2') + '/' + sid + '.log'),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-apply',
				click: () => pw.openLogViewer('socks', sid)
			}, _('View Log'))
		]);

		o = s.option(form.Flag, 'enable_autoswitch', _('Auto Switch'));
		o.default = '0'; o.rmempty = false;

		o = s.option(form.ListValue, 'backup_node_add_mode', _('Backup Node Addition Method'));
		o.depends('enable_autoswitch', '1');
		o.default = 'manual';
		o.value('manual', _('Manual'));
		o.value('batch', _('Batch'));

		const backupNodes = nodesHelper.buildGroupedItems(nodesTable, { filter: n => n.protocol !== '_shunt' });
		const bn = s.option(widgets.PWNodeDynamicList, 'autoswitch_backup_node', _('List of backup nodes'));
		bn.setItems(backupNodes);
		bn.depends('backup_node_add_mode', 'manual');
		bn.write = (section, val) => {
			const mainNode = uci.get('passwall2', section, 'node');
			const list = (Array.isArray(val) ? val : []).filter(x => x && x !== mainNode);
			if (list.length) uci.set('passwall2', section, 'autoswitch_backup_node', list);
			else uci.unset('passwall2', section, 'autoswitch_backup_node');
		};

		const kwBtns = s.option(form.DummyValue, '_kw_btns', ' ');
		kwBtns.depends('backup_node_add_mode', 'manual');
		kwBtns.renderWidget = () => E('div', { class: 'pw-btn-row' }, [
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-add',
				click() {
					const key = prompt(_('Please enter the node keyword, pay attention to distinguish between spaces, uppercase and lowercase.'), '');
					if (key) pw.socksAutoswitchAddNode(sid, key).then(() => window.location.reload());
				}
			}, _('Add nodes to the standby node list by keywords')),
			E('button', {
				type: 'button',
				class: 'btn cbi-button cbi-button-remove',
				click() {
					const key = prompt(_('Please enter the node keyword, pay attention to distinguish between spaces, uppercase and lowercase.'), '');
					if (key) pw.socksAutoswitchRemoveNode(sid, key).then(() => window.location.reload());
				}
			}, _('Delete nodes in the standby node list by keywords'))
		]);

		o = s.option(form.MultiValue, 'backup_node_group', _('Select Group'));
		o.depends('backup_node_add_mode', 'batch');
		o.widget = 'checkbox';
		o.value('default', _('default'));
		nodesHelper.getAllGroups().forEach(g => o.value(encodeURIComponent(g), g));

		o = s.option(form.Value, 'backup_node_match_rule', _('Node Matching Rules'),
			_('Example: <code>^A && B && !C && D$</code><br>Conditions are joined by <code>&&</code> (AND). Multiple groups can be separated by <code>||</code> (OR).'));
		o.depends('backup_node_add_mode', 'batch');

		o = s.option(form.Value, 'autoswitch_testing_time', _('How often to test'), _('Units:seconds'));
		o.datatype = 'min(10)'; o.default = '30'; o.depends('enable_autoswitch', '1');

		o = s.option(form.Value, 'autoswitch_connect_timeout', _('Timeout seconds'), _('Units:seconds'));
		o.datatype = 'min(1)'; o.default = '3'; o.depends('enable_autoswitch', '1');

		o = s.option(form.Value, 'autoswitch_retry_num', _('Timeout retry num'));
		o.datatype = 'min(1)'; o.default = '1'; o.depends('enable_autoswitch', '1');

		o = s.option(form.Flag, 'autoswitch_restore_switch', _('Restore Switch'), _('When detects main node is available, switch back to the main node.'));
		o.depends('enable_autoswitch', '1');

		o = s.option(form.Value, 'autoswitch_probe_url', _('Probe URL'), _('The URL used to detect the connection status.'));
		nodesHelper.getProbeUrls().forEach(([ k, l ]) => o.value(k, l));
		o.default = 'https://www.google.com/generate_204';
		o.depends('enable_autoswitch', '1');

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('settings'); } }, '← ' + _('Back to Basic Settings'))
		]);

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
