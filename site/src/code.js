// Writes the example on the page as code for each framework. test/site.spec.ts runs the HTML, React and Vue versions.
export const LANGS = { html: 'HTML', react: 'React', vue: 'Vue', rust: 'Rust', css: 'Style' };

const quote = (s) => `'${JSON.stringify(s).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
/** A JavaScript value as people write it: on one line when it fits. */
export function literal(v, pad = '') {
  if (typeof v === 'string') return quote(v);
  if (v === null || typeof v !== 'object') return String(v);
  const list = Array.isArray(v), inner = `${pad}  `;
  const parts = (pad) => (list ? v.map((x) => literal(x, pad)) : Object.entries(v).map(([k, x]) => `${/^[\w$]+$/.test(k) ? k : quote(k)}: ${literal(x, pad)}`));
  const line = list ? `[${parts(pad).join(', ')}]` : `{ ${parts(pad).join(', ')} }`;
  if (line.length < 72 && !line.includes('\n')) return line;
  return `${list ? '[' : '{'}\n${parts(inner).map((p) => `${inner}${p},`).join('\n')}\n${pad}${list ? ']' : '}'}`;
}
const simple = (v) => typeof v === 'boolean' || typeof v === 'number' || (typeof v === 'string' && v.length < 48 && !/["\n{}<>\\]/.test(v));
const text = (s) => s.replace(/[&<>{}]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The custom properties for a style, leaving out what is already the default. */
export const styleVars = ({ accent, radius, space, shadow }) => ({
  '--agentry-accent': accent, ...(radius !== 16 && { '--agentry-radius': `${radius}px` }), ...(space !== 1 && { '--agentry-space': `${space}em` }), ...(shadow && { '--agentry-shadow': '0 10px 30px -12px rgb(70 80 92 / .25)' }),
});

export function code(lang, { name, children = [], on = {} }, props, style) {
  const tag = `agentry-${name}`, listeners = Object.entries(on);
  const imports = [name, ...new Set(children.filter(Array.isArray).map(([t]) => t.replace('agentry-', '')))].map((n) => `import 'agentry-ui/${n}';`);
  if (lang === 'css') return `:root {\n${Object.entries(styleVars(style)).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`;
  if (lang === 'html') {
    const ids = [];
    const inner = children.map((c) => {
      if (!Array.isArray(c)) return text(c);
      const [t, p, body] = c, id = Object.keys(p).length ? `message-${ids.length + 1}` : '';
      if (id) ids.push([id, p]);
      return `\n  <${t}${id && ` id="${id}"`}>${text(body)}</${t}>`;
    }).join('');
    const set = [['example', props], ...ids].filter(([, p]) => Object.keys(p).length).map(([id, p]) => `  Object.assign(document.querySelector('#${id}'), ${literal(p, '  ')});`);
    const hear = listeners.map(([e, run]) => `  document.querySelector('#example').addEventListener('${e}', (event) => ${run});`);
    return `<${tag} id="example">${inner}${inner.includes('\n') ? '\n' : ''}</${tag}>\n\n<script type="module">\n${imports.map((i) => `  ${i}`).join('\n')}\n\n${[...set, ...hear].join('\n')}\n</script>`;
  }
  // Longer values get a name of their own.
  const entries = Object.entries(props), long = entries.filter(([, v]) => !simple(v));
  const attrs = (p, one) => Object.entries(p).map(([k, v]) => one(k, v, simple(v)));
  const element = (t, lines, body, pad) => (lines.length + (body.includes('\n') ? 1 : 0) < 2 ? `<${t}${lines.map((l) => ` ${l}`).join('')}>${body}</${t}>` : `<${t}\n${lines.map((l) => `${pad}  ${l}`).join('\n')}\n${pad}>${body}</${t}>`);
  const nest = (one, hear, pad) => {
    const inner = children.map((c) => (Array.isArray(c) ? `\n${pad}  ${element(c[0], attrs(c[1], one), text(c[2]), `${pad}  `)}` : text(c))).join('');
    return element(tag, [...attrs(props, one), ...listeners.map(hear)], inner.includes('\n') ? `${inner}\n${pad}` : inner, pad);
  };
  if (lang === 'react') {
    const body = nest((k, v, s) => (!s ? `${k}={${k}}` : typeof v === 'string' ? `${k}="${v}"` : `${k}={${v}}`), ([e, run]) => `on${e}={(event) => ${run}}`, '    ');
    return `${imports.join('\n')}\n\n${long.map(([k, v]) => `const ${k} = ${literal(v)};\n`).join('')}${long.length ? '\n' : ''}export function Example() {\n  return (\n    ${body}\n  );\n}`;
  }
  if (lang === 'vue') {
    const body = nest((k, v, s) => (!s ? `:${k}.prop="${k}"` : typeof v === 'string' ? `:${k}.prop="${quote(v)}"` : `:${k}.prop="${v}"`), ([e, run]) => `@${e}="(event) => ${run}"`, '  ');
    return `<script setup>\n${imports.join('\n')}\n${long.length ? `\n${long.map(([k, v]) => `const ${k} = ${literal(v)};`).join('\n')}\n` : ''}</script>\n\n<template>\n  ${body}\n</template>`;
  }
  const objects = long.filter(([, v]) => typeof v === 'object'), hears = listeners.length > 0;
  const body = nest((k, v, s) => `prop:${k}=${s || typeof v === 'string' ? JSON.stringify(v) : k}`, ([e]) => `on:${e}=move |event: ev::CustomEvent| { /* send event.detail() to your agent */ }`, '    ')
    .replace(/>([^<>{}"]*[^<>{}"\s][^<>{}"]*)<\//g, (_, t) => `>"${t}"</`); // Leptos wants text in quotes
  return `// Load the component in index.html: ${imports.join(' ')}\nuse leptos::{${hears ? 'ev, ' : ''}prelude::*};\n${objects.length ? 'use serde_json::json;\nuse wasm_bindgen::JsValue;\n\n/// Lists and objects go in as JavaScript values.\nfn js(v: serde_json::Value) -> JsValue { js_sys::JSON::parse(&v.to_string()).unwrap() }\n' : ''}\n#[component]\nfn Example() -> impl IntoView {\n${objects.map(([k, v]) => `  let ${k} = js(json!(${JSON.stringify(v, null, 2).replaceAll('\n', '\n  ')}));\n`).join('')}  view! {\n    ${body}\n  }\n}`;
}
