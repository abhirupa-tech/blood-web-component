/** A line icon that only decorates: the words beside it carry the meaning. */
export function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of [['class', 'icon'], ['viewBox', '0 0 24 24'], ['aria-hidden', 'true']]) svg.setAttribute(k!, v!);
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
}
export const CHEVRON = 'm6 9 6 6 6-6';

export const iconCss = `
.icon { flex: none; inline-size: 1.2em; block-size: 1.2em; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
`;
