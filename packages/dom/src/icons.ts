// SPDX-License-Identifier: MIT
// The few icons the web table draws, as SVG elements (never as markup text). Their shapes are drawn with lines in the text's
// colour. The button around an icon gives it its name.

const PATHS = {
  edit: 'M10.5 2.5l3 3L6 13l-3.5.5L3 10zM9 4l3 3',
  save: 'M3 8.5l3.2 3L13 4.5',
  cancel: 'M4 4l8 8M12 4l-8 8',
  grip: 'M6 3.5h.01M10 3.5h.01M6 8h.01M10 8h.01M6 12.5h.01M10 12.5h.01',
  pin: 'M6 2h4l-.5 4.5L12 9v1H4V9l2.5-2.5zM8 10v4.5',
};

export type IconName = keyof typeof PATHS;

export function icon(doc: Document, name: IconName): Element {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'pg-glyph');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
