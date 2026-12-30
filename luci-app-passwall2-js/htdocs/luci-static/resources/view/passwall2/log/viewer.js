'use strict';
'require view';
'require passwall2.rpc as pw';

return view.extend({
	load() {
		const type = pw.getQueryParam('type') || 'redir';
		const id = pw.getQueryParam('id') || '';
		if (type === 'socks') return pw.getSocksLog(id);
		if (type === 'server') return pw.serverLog(id);
		if (type === 'config') return pw.genClientConfig(id);
		return pw.getRedirLog(id);
	},
	render(res) {
		pw.loadCSS();
		const type = pw.getQueryParam('type') || 'redir';
		const id = pw.getQueryParam('id') || '';
		if (!res || res.code !== 1) {
			return E('div', { class: 'cbi-section' }, [
				E('p', { class: 'pw-red' }, (res && res.error) ? res.error : _('Not enabled log'))
			]);
		}
		const content = res.content || '';
		const downloadBtn = (type === 'config') ? E('button', {
			type: 'button',
			class: 'btn cbi-button cbi-button-apply',
			click() {
				pw.downloadBlob(new Blob([ content ], { type: 'application/json' }), 'config_' + id + '.json');
			}
		}, _('Download JSON')) : null;
		const copyBtn = E('button', {
			type: 'button',
			class: 'btn cbi-button',
			click() {
				if (navigator.clipboard) navigator.clipboard.writeText(content).then(() => pw.notify(_('Copied')));
			}
		}, _('Copy'));

		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, (type === 'config' ? _('Client Config') : _('Log')) + (id ? ' - ' + id : '')),
			E('div', { class: 'pw-btn-row' }, [ copyBtn, downloadBtn ].filter(Boolean)),
			E('textarea', {
				class: 'cbi-input-textarea pw-log-area',
				rows: 38,
				wrap: 'off',
				readonly: 'readonly'
			}, content)
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
