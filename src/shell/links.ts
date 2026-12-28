import { checkUrl, type Checked, type UrlPolicy } from './policy.ts';

/** Turns an inert anchor into a link, or leaves it as text. Shows the real host unless the text already does. */
export function activateLink(a: HTMLElement, address: string, title: string, policy: UrlPolicy): Checked {
  const checked = checkUrl('link', address, policy);
  if (!checked.ok) {
    a.classList.add('blocked');
    return checked;
  }
  a.setAttribute('href', checked.href);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer nofollow');
  if (title) a.title = title;
  const text = a.textContent!.trim();
  if (text !== checked.host && text !== address && text !== checked.href && `mailto:${text}` !== address) a.dataset.host = checked.host;
  return checked;
}

export const linkCss = `
a[href] { color: var(--_accent); text-decoration: underline; text-underline-offset: .2em; text-decoration-thickness: 1px; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); } a[href]:hover { text-decoration-color: currentColor; }
a[data-host]::after { content: ' (' attr(data-host) ')'; color: var(--_quiet); font-size: .85em; }
`;

/** Fires `agentry-link` before a link opens, however it was clicked. The app can cancel it. */
export function watchLinks(root: ShadowRoot, emit: (detail: { href: string; host: string }) => boolean): void {
  const onClick = (e: Event) => {
    const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
    if (a && !emit({ href: a.href, host: a.protocol === 'mailto:' ? 'email' : a.host })) e.preventDefault();
  };
  root.addEventListener('click', onClick);
  root.addEventListener('auxclick', (e) => { if ((e as MouseEvent).button === 1) onClick(e); });
}
