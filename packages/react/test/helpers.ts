// SPDX-License-Identifier: MIT
// React in happy-dom. Import this file before react-dom: it puts the window in place, which React looks for when it loads.

import { Window } from 'happy-dom';
import type { ReactNode } from 'react';
import type { TableSpec } from '@plaidgrid/core';

export const win = new Window({ url: 'https://example.test/people' }) as unknown as globalThis.Window & typeof globalThis;
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = win;
globals.document = win.document;
for (const name of ['HTMLElement', 'HTMLIFrameElement', 'Element', 'Node', 'Event', 'FormData', 'MutationObserver']) globals[name] = (win as unknown as Record<string, unknown>)[name];
globals.IS_REACT_ACT_ENVIRONMENT = true;

export const React = await import('react');
export const { createRoot, hydrateRoot } = await import('react-dom/client');
export const { act, createElement: h } = React;

/** What React says in the console while the tests run; a test that expects nothing checks that this is empty. */
export const complaints: string[] = [];
const say = console.error;
console.error = (...args: unknown[]) => {
  complaints.push(args.map(String).join(' '));
  say(...args);
};

export function page() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  return {
    host,
    draw: (node: ReactNode) => act(async () => root.render(node)),
    async close() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

export function $<T extends HTMLElement = HTMLInputElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector(selector);
  if (!el) throw new Error('no element for ' + selector);
  return el as T;
}

/** Sets a value the way a person's typing does, past React's own tracking of the value property. */
export function type(el: HTMLInputElement, value: string): Promise<void> {
  return act(async () => {
    el.focus();
    const proto = Object.getPrototypeOf(el) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
  });
}

export const click = (el: Element): Promise<void> => act(async () => (el as HTMLElement).click());

/** Lets answers, timers and microtasks run. */
export const settle = (ms = 5): Promise<void> => act(async () => new Promise((r) => setTimeout(r, ms)));

export interface Row {
  id: number;
  name: string;
  team: string;
}

export const spec: TableSpec = {
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'name', title: 'Name', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'team', title: 'Team', kind: 'text', sortable: true, allowed: ['red', 'blue'] },
    { id: 'id', title: 'Id', kind: 'int', sortable: true },
  ],
  filters: [{ name: 'team', column: 'team', op: 'in' }],
  paging: { size: 2 },
};

export const people: Row[] = [
  { id: 1, name: 'Ana', team: 'red' },
  { id: 2, name: 'Budi', team: 'blue' },
  { id: 3, name: 'Citra', team: 'red' },
  { id: 4, name: 'Dewi', team: 'blue' },
  { id: 5, name: 'Eko', team: 'red' },
];

export const names = (root: ParentNode): string[] => Array.from(root.querySelectorAll('tbody tr[data-pg-id] th')).map((e) => (e.textContent ?? '').trim());
export const button = (root: ParentNode, words: string): HTMLElement => {
  const found = Array.from(root.querySelectorAll('button')).find((b) => b.textContent === words || b.getAttribute('aria-label') === words);
  if (!found) throw new Error('no button ' + words);
  return found;
};
