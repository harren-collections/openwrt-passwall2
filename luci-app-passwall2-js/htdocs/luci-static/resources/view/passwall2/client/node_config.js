'use strict';
'require view';
'require form';
'require uci';
'require ui';
'require passwall2.rpc as pw';
'require passwall2.nodes as nodesHelper';
'require passwall2.share as share';
'require passwall2.client_types.singbox as singboxType';
'require passwall2.client_types.xray as xrayType';
'require passwall2.client_types.ss_rust as ssRustType';
'require passwall2.client_types.ssr as ssrType';

const TYPE_MODULES = [ singboxType, xrayType, ssRustType, ssrType ];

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
			window.location.href = pw.url('node_list');
			return E('div');
		}
		const env = data[1] || {};
		const validRes = data[2] || {};
		const netInfo = data[3] || {};
		const available = TYPE_MODULES.filter(m => m.isAvailable(env));
		if (!available.length) {
			return E('div', { class: 'cbi-section' }, [
				E('p', { class: 'pw-red' }, _('No proxy core binary found (sing-box / xray / sslocal / ssr-local).'))
			]);
		}

		const previewType = pw.getQueryParam('pw_type');
		const previewProtocol = pw.getQueryParam('pw_protocol');
		const previewShuntGroup = pw.getQueryParam('pw_shunt_group');
		let activeType = (previewType && available.some(x => x.typeName === previewType))
			? previewType
			: (uci.get('passwall2', sid, 'type') || available[0].typeName);
		if (!available.some(x => x.typeName === activeType)) activeType = available[0].typeName;
		const activeMod = available.find(x => x.typeName === activeType);

		const groups = nodesHelper.getAllGroups(sid);
		const m = new form.Map('passwall2');
		const origSave = m.save;
		m.save = function() {
			return origSave.apply(this, arguments).then(res => {
				pw.replaceQueryParams({ pw_type: null, pw_protocol: null, pw_shunt_group: null });
				return res;
			});
		};
		const s = m.section(form.NamedSection, sid, 'nodes', _('Node Config'));
		s.addremove = false;

		// Share / Import / Preview toolbar
		const shareOpt = s.option(form.DummyValue, '_share_bar', ' ');
		shareOpt.renderWidget = () => {
			const statusSpan = E('span', { style: 'margin-left:8px;' });
			return E('div', { class: 'pw-btn-row' }, [
				E('button', {
					type: 'button',
					class: 'btn cbi-button cbi-button-apply',
					click() {
						const link = prompt(_('Paste Share URL Here'), '');
						if (!link) return;
						const res = share.importFromUrl(sid, link, env);
						if (!res.ok) {
							statusSpan.className = 'pw-red';
							statusSpan.textContent = res.error;
							return;
						}
						uci.save().then(() => {
							window.location.href = pw.url('node_config', { id: sid });
						});
					}
				}, _('Import from URL')),
				E('button', {
					type: 'button',
					class: 'btn cbi-button',
					click() {
						const url = share.buildShareUrl(sid);
						if (!url) { alert(_('Not a supported scheme')); return; }
						if (navigator.clipboard) {
							navigator.clipboard.writeText(url).then(() => {
								statusSpan.className = 'pw-green';
								statusSpan.textContent = _('Share URL to clipboard successfully.');
							}).catch(() => { prompt(_('Share URL'), url); });
						} else {
							prompt(_('Share URL'), url);
						}
					}
				}, _('Export URL')),
				E('button', {
					type: 'button',
					class: 'btn cbi-button',
					click() {
						const url = share.buildShareUrl(sid);
						if (!url) { alert(_('Not a supported scheme')); return; }
						share.showQrModal(url);
					}
				}, _('QR Code')),
				E('button', {
					type: 'button',
					class: 'btn cbi-button',
					click() { pw.openLogViewer('config', sid); }
				}, _('Preview Config')),
				statusSpan
			]);
		};

		let o = s.option(form.Value, 'remarks', _('Node Remarks'));
		o.default = _('Remarks');
		o.rmempty = false;

		o = s.option(form.Value, 'group', _('Group Name'));
		o.default = '';
		o.value('', _('default'));
		groups.forEach(g => o.value(g));
		o.write = (section, v) => {
			const trimmed = String(v || '').trim();
			const lower = trimmed.toLowerCase();
			if (!lower || lower === 'default') uci.unset('passwall2', section, 'group');
			else {
				const hit = groups.find(g => g.toLowerCase() === lower);
				uci.set('passwall2', section, 'group', hit || trimmed);
			}
		};

		const typeOpt = s.option(form.ListValue, 'type', _('Type'));
		available.forEach(mod => typeOpt.value(mod.typeName, mod.label));
		typeOpt.cfgvalue = () => activeType;
		if (previewType || !uci.get('passwall2', sid, 'type')) typeOpt.forcewrite = true;
		typeOpt.onchange = (ev, section, newType) => {
			if (newType && newType !== activeType) {
				pw.go('node_config', { id: sid, pw_type: newType });
			}
		};

		activeMod.build({
			m, s, sid, env,
			nodeList: validRes.node_list || {},
			netInfo,
			previewProtocol,
			previewShuntGroup,
			onProtocolChange(newProto) {
				pw.go('node_config', { id: sid, pw_type: activeType, pw_protocol: newProto });
			},
			onShuntGroupChange(newGrp) {
				pw.go('node_config', { id: sid, pw_type: activeType, pw_protocol: '_shunt', pw_shunt_group: newGrp });
			}
		});

		const backBtn = E('div', { style: 'margin-bottom:0.75rem;' }, [
			E('button', { type: 'button', class: 'btn cbi-button', click: () => { window.location.href = pw.url('node_list'); } }, '← ' + _('Back to Node List'))
		]);

		return m.render().then(el => E('div', {}, [ backBtn, el ]));
	}
});
