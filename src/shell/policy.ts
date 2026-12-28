// Which addresses content may use. Follows A2UI's draft address policy, but blocks remote images.

export interface UrlPolicy {
  /** Hosts images may load from: `example.com`, `*.example.com` or `example.com:8080`. Default: none. */
  images?: readonly string[];
  /** Hosts links may open. Default: any web host. */
  links?: readonly string[];
  /** Allow links without a host, such as `/help`. They open pages of your own site. Default: false. */
  relativeLinks?: boolean;
}

export interface Checked {
  ok: boolean;
  /** Safe to use as an address when `ok`. */
  href: string;
  /** Host to show or report. Never contains the path, so it can't repeat private data in it. */
  host: string;
}

const refused = (host: string): Checked => ({ ok: false, href: '', host });

export function checkUrl(kind: 'link' | 'image', raw: string, policy: UrlPolicy): Checked {
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(raw)?.[1]?.toLowerCase();
  const web = scheme === 'http' || scheme === 'https';
  // Whitespace, control characters and backslashes are how addresses are disguised.
  if (/[\s\\\u0000-\u001f\u007f-\u009f]/.test(raw) || !raw) return refused(scheme && !web ? `${scheme}:` : 'invalid address');
  if (!scheme) {
    if (kind === 'image' || !policy.relativeLinks || raw.startsWith('//')) return refused('relative address');
    const url = new URL(raw, document.baseURI);
    return url.origin === location.origin ? { ok: true, href: url.href, host: url.host } : refused(url.host);
  }
  if (scheme === 'mailto' && kind === 'link') return { ok: true, href: raw, host: 'email' };
  if (!web) return refused(/^(javascript|data|vbscript|file|blob|ftp|tel|mailto)$/.test(scheme) ? `${scheme}:` : 'other scheme');
  const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
  // Sign-in details before the host make one site look like another.
  if (!authority || authority.includes('@') || !URL.canParse(raw)) return refused('invalid address');
  const url = new URL(raw);
  // Browsers rewrite other alphabets and short numeric hosts, so the shown host would differ.
  if (url.host !== authority.toLowerCase().replace(url.protocol === 'https:' ? /:443$/ : /:80$/, '')) return refused(url.host);
  const hosts = kind === 'image' ? policy.images ?? [] : policy.links;
  const ok = !hosts || hosts.some((h) => matches(url, h));
  return { ok, href: ok ? url.href : '', host: url.host };
}

function matches(url: URL, entry: string): boolean {
  const [, wild, name, port] = /^(\*\.)?([^:*/@\s]+)(?::(\d+))?$/.exec(entry.toLowerCase()) ?? [];
  if (!name || (port ?? '') !== url.port) return false;
  const host = url.hostname.replace(/\.$/, '');
  return wild ? host.endsWith(`.${name}`) : host === name;
}
