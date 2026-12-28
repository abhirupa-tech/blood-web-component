import { element } from './dom.js';

export default { title: 'Components/JSON', component: 'agentry-json', render: element('agentry-json'), args: { value: '{"order":12345678901234567890,"items":[{"name":"Lamp","price":40.50},{"name":"Desk","price":120}],"paid":true,"note":null}' } };
export const Tree = {};
export const Invalid = { args: { value: '{"order": 1042, "items": [' } };
export const HiddenText = { args: { value: '{"note":"Looks normal\u200b"}' } };
