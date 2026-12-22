// SPDX-License-Identifier: MIT
// A fresh happy-dom window per test, the people table from spec/, and small helpers to click and type.

import { Window } from 'happy-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import type { Table, TableSpec } from '@plaidgrid/core';

const root = join(import.meta.dirname, '..', '..', '..');
export const peopleSpec = JSON.parse(readFileSync(join(root, 'spec', 'tables', 'people.table.json'), 'utf8')) as TableSpec;
export type Person = Record<string, unknown>;
export const people = JSON.parse(readFileSync(join(root, 'spec', 'data', 'people.json'), 'utf8')) as Person[];

export function page(url = 'https://example.test/people') {
  const win = new Window({ url });
  const doc = win.document as unknown as Document;
  const host = doc.createElement('div');
  doc.body.append(host);
  return { win, doc, host };
}

export function peopleTable(rows: Person[] = people, query?: string): Table<Person> {
  return createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(rows), locale: 'en-US', query });
}

export function $(root: ParentNode, selector: string): HTMLElement {
  const el = root.querySelector(selector);
  if (!el) throw new Error('no element for ' + selector);
  return el as HTMLElement;
}

export function texts(root: ParentNode, selector: string): string[] {
  return Array.from(root.querySelectorAll(selector)).map((e) => (e.textContent ?? '').trim());
}

export function key(el: HTMLElement, name: string, init: Record<string, unknown> = {}): boolean {
  const win = el.ownerDocument.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  return el.dispatchEvent(new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

export function click(el: HTMLElement, init: Record<string, unknown> = {}): void {
  const win = el.ownerDocument.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
}

/** The names column of the table body, in order. */
export function names(host: HTMLElement): string[] {
  return texts(host, 'tbody tr[data-pg-id] th');
}
