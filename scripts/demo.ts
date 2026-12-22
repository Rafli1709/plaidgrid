// SPDX-License-Identifier: MIT
// Builds the demo into demo/build with no bundler: every .ts file has its types stripped (Node's own stripper) and its
// imports pointed at the built files. `node scripts/demo.ts` builds; `node scripts/demo.ts serve` also serves it on
// http://localhost:5173 (PORT to change), for this computer only, with a real server at /api/invoices: the Node adapter
// (@plaidgrid/server) answering from the 133 invoices in an SQLite database in memory (node:sqlite). `node scripts/demo.ts
// playground` builds the copy for the docs site into demo/playground, without the real server choice.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, normalize } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { defineTable } from '@plaidgrid/core';
import { readQuery, respond, sqlPieces } from '@plaidgrid/server';
import { invoicesSpec, makeInvoices } from '../demo/invoices.ts';

const root = join(import.meta.dirname, '..');
const out = join(root, 'demo', 'build');

function compile(from: string, to: string, packages: Record<string, string>): void {
  mkdirSync(to, { recursive: true });
  for (const file of readdirSync(from).filter((f) => f.endsWith('.ts'))) {
    let js = stripTypeScriptTypes(readFileSync(join(from, file), 'utf8'));
    js = js.replace(/(from\s+|import\s*\(\s*)'([^']+)'/g, (whole, lead: string, spec: string) => {
      if (packages[spec]) return lead + "'" + packages[spec] + "'";
      if (spec.startsWith('.') && spec.endsWith('.ts')) return lead + "'" + spec.slice(0, -3) + ".js'";
      return whole;
    });
    writeFileSync(join(to, file.replace(/\.ts$/, '.js')), js);
  }
}

/**
 * Builds the demo into `to`. `playground` builds the copy for the docs site, which has no server behind it: the "real server"
 * choice is left out, so the page offers rows in the page and the stand-in server.
 */
export function buildDemo(to: string = out, playground = false): string {
  const out = to;
  rmSync(out, { recursive: true, force: true });
  compile(join(root, 'packages', 'core', 'src'), join(out, 'core'), {});
  compile(join(root, 'packages', 'dom', 'src'), join(out, 'dom'), { '@plaidgrid/core': '../core/index.js' });
  compile(join(root, 'demo'), out, { '@plaidgrid/core': './core/index.js', '@plaidgrid/dom': './dom/index.js' });
  for (const file of ['index.html', 'demo.css']) copyFileSync(join(root, 'demo', file), join(out, file));
  if (playground) {
    const page = join(out, 'index.html');
    const html = readFileSync(page, 'utf8');
    const without = html.replace(/^\s*<label><input type="radio" name="data" value="api">.*\n/m, '');
    if (without === html) throw new Error('the playground build could not find the real server choice in demo/index.html');
    writeFileSync(page, without);
  }
  copyFileSync(join(root, 'packages', 'dom', 'plaidgrid.css'), join(out, 'plaidgrid.css'));
  // The same definition and rows for the PHP demo server (demo/php), so both servers answer from identical data.
  writeFileSync(join(out, 'invoices.table.json'), JSON.stringify(invoicesSpec, null, 2) + '\n');
  writeFileSync(join(out, 'invoices.json'), JSON.stringify(makeInvoices()) + '\n');
  return out;
}

/** The demo's real server: /api/invoices answered by the Node adapter on SQLite, the way a Fastify or Express route would. */
export function invoicesApi(): (queryText: string) => string {
  const spec = defineTable(invoicesSpec);
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE invoices (no TEXT PRIMARY KEY, client TEXT, status TEXT, issued TEXT, due TEXT, amount NUMERIC, monthly INTEGER, note TEXT)');
  const insert = db.prepare('INSERT INTO invoices VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const i of makeInvoices()) insert.run(i.no, i.client, i.status, i.issued, i.due, i.amount, i.monthly ? 1 : 0, i.note === '' ? null : i.note);
  return (queryText) => {
    const query = readQuery(spec, queryText);
    const sql = sqlPieces(spec, query, { dialect: 'sqlite' });
    const where = sql.where ? ' WHERE ' + sql.where : '';
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM invoices' + where).get(...(sql.values as never[])) as { n: number };
    const rows = db
      .prepare('SELECT no, client, status, issued, due, amount, monthly, note FROM invoices' + where + ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset)
      .all(...(sql.values as never[])) as Record<string, unknown>[];
    return JSON.stringify(respond(query, rows, n));
  };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

export function serveDemo(port: number): Promise<{ url: string; close: () => Promise<void> }> {
  const api = invoicesApi();
  const server = createServer((req, res) => {
    const [pathPart, ...rest] = (req.url ?? '/').split('?');
    if (pathPart === '/api/invoices') {
      // The raw query string, so repeated names reach the adapter as they were sent.
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(api(rest.join('?')));
      return;
    }
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    let file = join(out, path);
    if (!file.startsWith(out) || !existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const real = typeof address === 'object' && address ? address.port : port;
      resolve({ url: 'http://localhost:' + real + '/', close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}

if (import.meta.main) {
  const dir = process.argv[2] === 'playground' ? buildDemo(join(root, 'demo', 'playground'), true) : buildDemo();
  console.log('demo built in ' + dir);
  if (process.argv[2] === 'serve') {
    const { url } = await serveDemo(Number(process.env.PORT ?? 5173));
    console.log('serving on ' + url + ' (Ctrl+C to stop)');
  }
}
