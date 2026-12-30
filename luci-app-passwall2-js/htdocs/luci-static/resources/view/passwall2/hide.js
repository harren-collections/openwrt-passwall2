'use strict';
'require view';
'require passwall2.rpc as pw';

return view.extend({
	load() {
		return pw.hideMenu();
	},
	render() {
		pw.loadCSS();
		setTimeout(() => { window.location.href = L.url('admin/status/overview'); }, 1500);
		return E('div', { class: 'cbi-section' }, [
			E('p', {}, _('PassWall 2 hidden from main menu. Redirecting...'))
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
