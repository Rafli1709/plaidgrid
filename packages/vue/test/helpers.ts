// SPDX-License-Identifier: MIT
// Vue in happy-dom. Import this file before vue: it puts the window in place, which Vue looks for when it loads.

import { Window } from 'happy-dom';
import type { Component } from 'vue';
import type { TableSpec } from '@plaidgrid/core';

export const win = new Window({ url: 'https://example.test/people' }) as unknown as globalThis.Window & typeof globalThis;
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = win;
globals.document = win.document;
for (const name of ['HTMLElement', 'SVGElement', 'Element', 'Node', 'Event', 'MutationObserver', 'ShadowRoot']) globals[name] = (win as unknown as Record<string, unknown>)[name];

export const Vue = await import('vue');

/** What Vue warns about while the tests run; each test checks that this is empty. */
export const complaints: string[] = [];

export function page(component: Component) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = Vue.createApp(component);
  app.config.warnHandler = (message) => complaints.push(message);
  app.config.errorHandler = (error) => complaints.push(String(error));
  app.mount(host);
  return {
    host,
    close() {
      app.unmount();
      host.remove();
    },
  };
}

/** Lets Vue's scheduler, the portals and any timers run. */
export const settle = () => new Promise<void>((done) => setTimeout(done, 5));

export function $<T extends HTMLElement = HTMLInputElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector(selector);
  if (!el) throw new Error('no element for ' + selector);
  return el as T;
}

export const click = async (el: Element) => {
  (el as HTMLElement).click();
  await settle();
};

export interface Row {
  id: number;
  name: string;
  team: string;
}

export const spec: TableSpec = {
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'name', title: 'Name', kind: 'text', sortable: true, searchable: true, priority: 1, editable: true },
    { id: 'team', title: 'Team', kind: 'text', sortable: true },
    { id: 'id', title: 'Id', kind: 'int', sortable: true },
  ],
  paging: { size: 3 },
};

export const people = (): Row[] => [
  { id: 1, name: 'Ana', team: 'red' },
  { id: 2, name: 'Budi', team: 'blue' },
  { id: 3, name: 'Citra', team: 'red' },
  { id: 4, name: 'Dewi', team: 'blue' },
];

export const names = (root: ParentNode): string[] => Array.from(root.querySelectorAll('tbody tr[data-pg-id] th')).map((e) => (e.textContent ?? '').trim());
