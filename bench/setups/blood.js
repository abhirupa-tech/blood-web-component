export async function create(host) {
  // The library is used exactly as published.
  await import(/* @vite-ignore */ new URL('../dist/markdown.js', document.baseURI).href);
  let el, sent = 0;
  return {
    async ready() {
      this.mount();
      el.value = '## x';
      // The heading appears once the module has loaded.
      for (let i = 0; !this.headings(); i++) { if (i > 600) throw new Error('The module did not load.'); await new Promise(requestAnimationFrame); }
      this.unmount();
    },
    mount() { el = document.createElement('agentry-markdown'); host.append(el); sent = 0; },
    show(text) { el.value = text; },
    stream(text) { el.append(text.slice(sent)); sent = text.length; },
    end() { el.finish(); },
    unmount() { el.remove(); },
    headings: () => el.shadowRoot.querySelectorAll('h2').length,
  };
}
