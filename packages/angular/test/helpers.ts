// SPDX-License-Identifier: MIT
// Angular in happy-dom. Import this file before Angular: it puts the window in place, loads Angular's compiler and turns the
// component's decorators into JavaScript as the source is imported. Angular then compiles the templates as they run; the
// package that is published is compiled ahead by ngc (see scripts/build.ts).

import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import ts from 'typescript';
import type { TableSpec } from '@plaidgrid/core';

export const win = new Window({ url: 'https://example.test/people' }) as unknown as globalThis.Window & typeof globalThis;
const source = win as unknown as Record<string, unknown>;
const globals = globalThis as unknown as Record<string, unknown>;
const wanted = new Set(['window', 'document', 'customElements', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'Node', 'Element', 'Event', 'CustomEvent', 'Text', 'Comment', 'DocumentFragment', 'MutationObserver']);
for (let proto: object | null = source; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
  for (const name of Object.getOwnPropertyNames(proto)) if (/^(HTML|SVG)[A-Za-z]*Element$/.test(name)) wanted.add(name);
}
for (const name of wanted) if (source[name] !== undefined) Object.defineProperty(globals, name, { value: source[name], configurable: true, writable: true });

registerHooks({
  load(url, context, nextLoad) {
    if (!/\/packages\/angular\/src\/.*\.ts$/.test(url)) return nextLoad(url, context);
    const out = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      fileName: fileURLToPath(url),
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true, useDefineForClassFields: false },
    });
    return { format: 'module', source: out.outputText, shortCircuit: true };
  },
});

await import('@angular/compiler');
export const core = await import('@angular/core');
const { createApplication } = await import('@angular/platform-browser');

/** What Angular reports while the tests run; each test checks that this is empty. */
export const complaints: string[] = [];
for (const kind of ['error', 'warn'] as const) console[kind] = (...args: unknown[]) => void complaints.push(args.map((a) => (a instanceof Error ? (a.stack ?? a.message) : String(a))).join(' '));

/** Lets change detection, templates and timers run. */
export const settle = () => new Promise<void>((done) => setTimeout(done, 5));

/** A page whose one component has the given template and fields. */
export async function page<T extends object>(template: string, imports: unknown[], Fields: new () => T) {
  const Host = core.Component({ selector: 'test-host', template, imports: imports as never[] })(Fields) as unknown as new () => T;
  const element = document.createElement('test-host');
  document.body.append(element);
  const app = await createApplication({ providers: [core.provideZonelessChangeDetection()] });
  const ref = app.bootstrap(Host, element);
  await settle();
  return {
    host: element,
    app: ref.instance as T,
    async close() {
      app.destroy();
      element.remove();
      await settle();
    },
  };
}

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
