'use strict';
'require view';
'require poll';
'require passwall2.rpc as pw';

return view.extend({
	render() {
		pw.loadCSS();
		let firstLoad = false;
		const ta = E('textarea', {
			id: 'pw-log-textarea',
			class: 'cbi-input-textarea pw-log-area',
			rows: 38,
			wrap: 'off',
			readonly: 'readonly'
		});

		const scrollToBottom = () => {
			ta.scrollTop = ta.scrollHeight;
		};

		const clearBtn = E('button', {
			type: 'button',
			class: 'btn cbi-button cbi-button-remove',
			click() {
				pw.clearLog().then(() => {
					ta.value = '';
					scrollToBottom();
				});
			}
		}, _('Clear logs'));

		poll.add(() => pw.getLog().then(res => {
			const atBottom = (ta.scrollTop + ta.clientHeight >= ta.scrollHeight - 16);
			ta.value = (res && res.content) ? res.content : '';
			if (!firstLoad) {
				scrollToBottom();
				firstLoad = true;
			} else if (atBottom) {
				scrollToBottom();
			}
		}), 2);

		return E('div', { class: 'cbi-section' }, [
			E('div', { class: 'pw-btn-row' }, [ clearBtn ]),
			ta
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
