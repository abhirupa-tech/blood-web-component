// Repeatable test documents shaped like agent replies. Used in Node and in the page.
export function makeDoc(bytes, seed = 7) {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const list = 'alpha beta gamma delta wasm agent render table filter markdown stream token patch memory linear shadow element'.split(' ');
  const words = (n) => Array.from({ length: n }, () => list[Math.floor(random() * list.length)]).join(' ');
  let out = '';
  for (let i = 0; out.length < bytes; i++) {
    out += `## Section ${i} ${words(3)}\n\n${words(40)} **${words(2)}** and \`${words(1)}\` see [${words(2)}](https://example.com/${i}).\n\n- ${words(6)}\n- ${words(5)}\n\n| a | b |\n|---|:-:|\n| ${words(2)} | ${words(2)} |\n\n\`\`\`js\nconst x = ${i};\n\`\`\`\n\n`;
  }
  return out;
}
