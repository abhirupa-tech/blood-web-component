import { el } from './dom.js';

const cities = ['Oslo', 'Berlin', 'Delhi', 'São Paulo'];
const csv = (rows) => `Order,Customer,City,Amount\n${Array.from({ length: rows }, (_, i) => `${1000 + i},Customer ${(i * 7919) % 5000},${cities[i % 4]},${((i * 7907) % 100000) / 100}`).join('\n')}`;
export default {
  title: 'Components/Table', component: 'agentry-table', args: { rows: 500 },
  argTypes: { rows: { control: { type: 'number', min: 0, max: 500000 }, description: 'Rows of sample data' } },
  render: ({ rows, columns, filter, sort }) => {
    const t = el('agentry-table', { ...(columns && { columns }), ...(filter && { filter }), ...(sort && { sort }) });
    void t.loadCsv(csv(rows));
    return t;
  },
};
export const Orders = {};
export const HundredThousandRows = { name: '100,000 rows', args: { rows: 100_000 } };
export const FilteredAndSorted = { args: { filter: 'oslo', sort: { column: 3, descending: true }, columns: [{}, {}, {}, { label: 'Amount (€)', type: 'number' }] } };
