// The question and answer every chat in the race gets. Written for this page, and long on purpose: short replies are quick everywhere.
export const QUESTION = 'Why did orders drop last week, and what should each store change?';
const STORES = 'Amsterdam Antwerp Athens Barcelona Berlin Bologna Bristol Brussels Cologne Copenhagen Cork Dresden Dublin Florence Geneva Ghent Graz Hamburg Helsinki Krakow Leeds Leipzig Lisbon Ljubljana London Lyon Madrid Malmo Milan Munich Naples Nice Oslo Paris Porto Prague Riga Rome Seville Stockholm Tallinn Turin Utrecht Valencia Vienna Vilnius Warsaw Zurich'.split(' ');
const CAUSES = ['a slow payment page', 'two days without the desk lamp in stock', 'a delivery price that went up', 'search results that hid new items', 'a discount code that stopped working', 'late parcels from one carrier'];
const FIXES = ['move the payment button above the summary', 'raise the reorder point', 'show the delivery price on the product page', 'put new items back in search', 'extend the code to Sunday', 'send parcels with the second carrier'];
export const END = 'That is the whole report.';

export function answer() {
  let out = `Orders fell **7%** last week. One change explains most of it: the payment page took longer to load after Tuesday’s update. Here is what each store saw, and what to change first.\n\n`;
  STORES.forEach((store, i) => {
    const before = 420 + ((i * 97) % 380), drop = 3 + ((i * 5) % 11), cause = i % CAUSES.length;
    out += `## ${store}\n\nOrders went from ${before} to **${Math.round(before * (1 - drop / 100))}**, mostly because of ${CAUSES[cause]}. The [full numbers](https://example.com/stores/${i + 1}) show the change began on Tuesday afternoon.\n\n| Day | Orders | Change |\n| --- | ---: | ---: |\n| Monday | ${Math.round(before / 6)} | 0% |\n| Wednesday | ${Math.round((before / 6) * (1 - drop / 100))} | −${drop}% |\n| Friday | ${Math.round((before / 6) * (1 - (drop + 2) / 100))} | −${drop + 2}% |\n\n1. First, ${FIXES[cause]}.\n2. Then watch the \`${store.toLowerCase()}_checkout\` numbers for three days.\n\n`;
    if (i % 4 === 0) out += `\`\`\`js\nawait store('${store.toLowerCase()}').update({ retries: 3, timeout: ${30 + i} });\n\`\`\`\n\n`;
  });
  return out + END;
}
