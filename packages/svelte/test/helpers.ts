// SPDX-License-Identifier: MIT
// Svelte in happy-dom. Import this file before svelte: it puts the window in place, resolves svelte's browser code (each
// test file runs in a process of its own) and compiles .svelte files as they are imported.

import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { compile } from 'svelte/compiler';
import type { TableSpec } from '@plaidgrid/core';

export const win = new Window({ url: 'https://example.test/people' }) as unknown as globalThis.Window & typeof globalThis;
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = win;
globals.document = win.document;
// Svelte reaches for the window's classes by their names, as a page does
const source = win as unknown as Record<string, unknown>;
const wanted = new Set(['customElements', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'Node', 'Element', 'Event', 'CustomEvent', 'Text', 'Comment', 'DocumentFragment', 'MutationObserver']);
for (let proto: object | null = source; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
  for (const name of Object.getOwnPropertyNames(proto)) if (/^(HTML|SVG)[A-Za-z]*Element$/.test(name)) wanted.add(name);
}
for (const name of wanted) if (source[name] !== undefined) Object.defineProperty(globals, name, { value: source[name], configurable: true, writable: true });

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, { ...context, conditions: [...context.conditions, 'browser'] }),
  load(url, context, nextLoad) {
    if (!url.endsWith('.svelte')) return nextLoad(url, context);
    const filename = fileURLToPath(url);
    const { js, warnings } = compile(readFileSync(filename, 'utf8'), { filename, generate: 'client', css: 'injected', dev: true });
    complaints.push(...warnings.map((w) => w.message));
    return { format: 'module', source: js.code, shortCircuit: true };
  },
});

/** What Svelte warns about while the tests run; each test checks that this is empty. */
export const complaints: string[] = [];
const warn = console.warn;
console.warn = (...args: unknown[]) => {
  complaints.push(args.map(String).join(' '));
  warn(...args);
};

/** Lets effects, portals and timers run. */
export const settle = () => new Promise<void>((done) => setTimeout(done, 5));

export function $<T extends HTMLElement = HTMLInputElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector(selector);
  if (!el) throw new Error('no element for ' + selector);
  return el as T;
}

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
