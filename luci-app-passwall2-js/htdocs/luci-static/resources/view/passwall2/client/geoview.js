'use strict';
'require view';
'require passwall2.rpc as pw';

return view.extend({
	load() {
		pw.loadCSS();
		return pw.getEnv();
	},

	render(env) {
		if (!env || !env.has_geo_files) {
			return E('div', { class: 'cbi-section' }, [
				E('p', { class: 'pw-red' }, _('GeoIP/Geosite data files not found.'))
			]);
		}

		const textarea = E('textarea', {
			class: 'cbi-input-textarea pw-log-area',
			rows: 25,
			wrap: 'off',
			readonly: 'readonly'
		});
		const lookupInput = E('input', { type: 'text', class: 'cbi-input-text', inputmode: 'search', enterkeyhint: 'search' });
		const extractInput = E('input', { type: 'text', class: 'cbi-input-text', inputmode: 'search', enterkeyhint: 'search' });
		const lookupBtn = E('button', { type: 'button', class: 'btn cbi-button cbi-button-apply' }, _('Query'));
		const extractBtn = E('button', { type: 'button', class: 'btn cbi-button cbi-button-apply' }, _('Query'));

		const runQuery = (btn, action, input) => {
			const value = input.value.trim();
			if (!value) {
				alert(_('Please enter query content!'));
				return;
			}
			lookupBtn.disabled = true;
			extractBtn.disabled = true;
			btn.textContent = _('Querying');
			textarea.value = '';
			pw.geoView(action, value).then(res => {
				textarea.value = (res && res.content) || '';
			}).catch(err => {
				textarea.value = String(err);
			}).finally(() => {
				lookupBtn.disabled = false;
				extractBtn.disabled = false;
				btn.textContent = _('Query');
			});
		};

		lookupBtn.addEventListener('click', () => runQuery(lookupBtn, 'lookup', lookupInput));
		extractBtn.addEventListener('click', () => runQuery(extractBtn, 'extract', extractInput));
		lookupInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupBtn.click(); } });
		extractInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); extractBtn.click(); } });

		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, _('Geo View')),
			E('ul', { class: 'pw-faq-list' }, [
				E('b', { class: 'pw-faq-title' }, _('Tips:')),
				E('li', {}, '1. ' + _('By entering a domain or IP, you can query the Geo rule list they belong to.')),
				E('li', {}, '2. ' + _('By entering a GeoIP or Geosite, you can extract the domains/IPs they contain.')),
				E('li', {}, '3. ' + _('Use the GeoIP/Geosite query function to verify if the entered Geo rules are correct.'))
			]),
			E('div', { class: 'cbi-value' }, [
				E('label', { class: 'cbi-value-title' }, _('Domain/IP Query')),
				E('div', { class: 'cbi-value-field' }, [
					E('div', { class: 'pw-btn-row' }, [ lookupInput, lookupBtn ]),
					E('div', { class: 'cbi-value-description' }, _('Enter a domain or IP to query the Geo rule list they belong to.'))
				])
			]),
			E('div', { class: 'cbi-value' }, [
				E('label', { class: 'cbi-value-title' }, _('GeoIP/Geosite Query')),
				E('div', { class: 'cbi-value-field' }, [
					E('div', { class: 'pw-btn-row' }, [ extractInput, extractBtn ]),
					E('div', { class: 'cbi-value-description' }, _('Enter a GeoIP or Geosite to extract the domains/IPs they contain. Format: geoip:cn or geosite:gfw'))
				])
			]),
			textarea
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
