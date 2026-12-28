import type { AgentryDiff } from '../diff.ts';
import type { AgentryMarkdown } from '../markdown.ts';
import type { AgentryTable, Column } from '../table.ts';
import '../diff.ts';
import '../markdown.ts';
import '../table.ts';

export const CATALOG_ID = 'https://abhirupa-tech.github.io/blood-web-component/a2ui/v1/catalog.json';

type Props = Record<string, unknown>;
interface Component { tag: string; props: string[]; update(el: HTMLElement, props: Props): void }
const text = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

const shownCsv = new WeakMap<AgentryTable, string>();

/**
 * What an agent may choose, and the only properties it may set. Address policy, limits and requests
 * are left out on purpose: those belong to your app.
 */
export const components: Readonly<Record<string, Component>> = {
  AgentryMarkdown: {
    tag: 'agentry-markdown',
    props: ['value'],
    update(el, p) {
      const m = el as AgentryMarkdown, value = text(p.value);
      if (m.value !== value) m.value = value;
    },
  },
  AgentryDiff: {
    tag: 'agentry-diff',
    props: ['oldText', 'newText', 'mode', 'context'],
    update(el, p) {
      const d = el as AgentryDiff;
      if (d.oldText !== text(p.oldText)) d.oldText = text(p.oldText);
      if (d.newText !== text(p.newText)) d.newText = text(p.newText);
      const mode = p.mode === 'split' ? 'split' : 'unified';
      if (d.mode !== mode) d.mode = mode;
      const context = typeof p.context === 'number' ? Math.min(p.context, 1000) : 3;
      if (d.context !== context) d.context = context;
    },
  },
  AgentryTable: {
    tag: 'agentry-table',
    props: ['csv', 'columns'],
    update(el, p) {
      const t = el as AgentryTable, csv = text(p.csv);
      if (Array.isArray(p.columns)) t.columns = p.columns as Column[];
      if (shownCsv.get(t) !== csv) { shownCsv.set(t, csv); void t.loadCsv(csv); }
    },
  },
};

/** Creates or updates the element for one component. `props` must already have its data bindings resolved. */
export function renderComponent(name: string, props: Props, existing?: HTMLElement | null): HTMLElement | null {
  if (!Object.hasOwn(components, name)) return null;
  const c = components[name]!;
  const el = existing?.localName === c.tag ? existing : document.createElement(c.tag);
  c.update(el, props);
  return el;
}

/** The parts of `@a2ui/lit`, `@a2ui/web_core` and `zod` the bindings need. You pass them in, so this package depends on none of them. */
export interface LitParts {
  A2uiLitElement: any;
  Catalog: any;
  CommonSchemas: any;
  z: any;
}

/** Builds a catalog for A2UI's Lit renderer: `new MessageProcessor([basicCatalog, createLitCatalog({…})])`. */
export function createLitCatalog({ A2uiLitElement, Catalog, CommonSchemas, z }: LitParts): any {
  const schemas: Record<string, any> = {
    AgentryMarkdown: z.object({ value: CommonSchemas.DynamicString }),
    AgentryDiff: z.object({
      oldText: CommonSchemas.DynamicString,
      newText: CommonSchemas.DynamicString,
      mode: z.enum(['unified', 'split']).default('unified').optional(),
      context: z.number().int().min(0).max(1000).default(3).optional(),
    }),
    AgentryTable: z.object({
      csv: CommonSchemas.DynamicString,
      columns: z.array(z.object({ label: z.string().optional(), type: z.enum(['text', 'number']).optional(), align: z.enum(['start', 'end', 'center']).optional() })).optional(),
    }),
  };
  return new Catalog(CATALOG_ID, '1.0', Object.keys(components).map((name) => {
    const api = { name, schema: schemas[name] };
    const tagName = `a2ui-${components[name]!.tag}`;
    class Bound extends A2uiLitElement {
      readonly api = api;
      #el: HTMLElement | null = null;
      render(): HTMLElement | null {
        const props = this.controller?.props as Props | undefined;
        return props ? (this.#el = renderComponent(name, props, this.#el)) : null;
      }
    }
    const element = Bound as unknown as CustomElementConstructor;
    if (!customElements.get(tagName)) customElements.define(tagName, element);
    return { ...api, tagName, element };
  }));
}
