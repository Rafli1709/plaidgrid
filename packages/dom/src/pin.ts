// SPDX-License-Identifier: MIT
// Pinned columns: their cells stick to the start or the end while the table scrolls sideways. Where each one sticks is a CSS
// variable on the table, measured from the header, so rows drawn later need no measuring of their own.

import type { HeaderView } from '@plaidgrid/core';

export interface Place {
  side: 'start' | 'end';
  slot: number;
  /** The one next to the columns that scroll: it draws the line between them. */
  edge: boolean;
}

export interface Pins {
  /** The check box column sticks too when a column is pinned at the start, so a row's box stays with it. */
  select: Place | undefined;
  columns: Record<string, Place | undefined>;
}

export function pinPlaces(headers: HeaderView[], selectable: boolean): Pins {
  const starts = headers.filter((h) => h.pin === 'start').map((h) => h.id);
  const ends = headers.filter((h) => h.pin === 'end').map((h) => h.id);
  const columns: Record<string, Place | undefined> = {};
  const shift = selectable ? 1 : 0; // the check box column takes the first slot
  starts.forEach((id, i) => (columns[id] = { side: 'start', slot: i + shift, edge: i === starts.length - 1 }));
  ends.forEach((id, i) => (columns[id] = { side: 'end', slot: ends.length - 1 - i, edge: i === 0 }));
  return { select: selectable && starts.length > 0 ? { side: 'start', slot: 0, edge: false } : undefined, columns };
}

export function applyPin(cell: HTMLElement, place: Place | undefined): void {
  cell.classList.toggle('pg-pin', place !== undefined);
  cell.classList.toggle('pg-pin-start', place?.side === 'start');
  cell.classList.toggle('pg-pin-end', place?.side === 'end');
  cell.classList.toggle('pg-pin-edge', !!place?.edge);
  cell.style.removeProperty('inset-inline-start');
  cell.style.removeProperty('inset-inline-end');
  if (place) cell.style.setProperty('inset-inline-' + place.side, 'var(--pg-' + (place.side === 'start' ? 'ps' : 'pe') + place.slot + ')');
}

/** Measures the pinned header cells into the variables; when they would cover most of the table, they scroll like the rest. */
export function measurePins(table: HTMLElement, headRow: Element, scroll: HTMLElement): void {
  const cells = Array.from(headRow.children) as HTMLElement[];
  let start = 0;
  let end = 0;
  let slot = 0;
  for (const cell of cells) {
    if (!cell.classList.contains('pg-pin-start')) continue;
    table.style.setProperty('--pg-ps' + slot++, start + 'px');
    start += cell.getBoundingClientRect().width;
  }
  slot = 0;
  for (let i = cells.length - 1; i >= 0; i--) {
    if (!cells[i].classList.contains('pg-pin-end')) continue;
    table.style.setProperty('--pg-pe' + slot++, end + 'px');
    end += cells[i].getBoundingClientRect().width;
  }
  const room = scroll.clientWidth;
  table.classList.toggle('pg-unpinned', room > 0 && start + end > room * 0.75);
}
