'use strict';
'require view';
'require passwall2.rpc as pw';

return view.extend({
	load() {
		return pw.showMenu();
	},
	render() {
		pw.loadCSS();
		setTimeout(() => { window.location.href = pw.url('settings'); }, 1500);
		return E('div', { class: 'cbi-section' }, [
			E('p', {}, _('PassWall 2 menu restored. Redirecting...'))
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
