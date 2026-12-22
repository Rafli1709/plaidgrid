// SPDX-License-Identifier: MIT
// Test databases for the shared cases: SQLite in memory (node:sqlite) always, and MySQL 8 and PostgreSQL 16 when their
// addresses are given (PLAIDGRID_MYSQL, PLAIDGRID_POSTGRES). Each gets a people table filled with spec/data/people.json.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Dialect } from '../src/index.ts';

export const specDir = join(import.meta.dirname, '..', '..', '..', 'spec');
export const people: Record<string, unknown>[] = JSON.parse(readFileSync(join(specDir, 'data', 'people.json'), 'utf8'));
export const peopleTable = JSON.parse(readFileSync(join(specDir, 'tables', 'people.table.json'), 'utf8'));

export interface Db {
  dialect: Dialect;
  all(sql: string, values: unknown[]): Promise<Record<string, unknown>[]>;
  close(): Promise<void>;
}

const COLUMNS = ['id', 'name', 'email', 'team', 'status', 'city', 'desk', 'age', 'score', 'joined', 'remote', 'note'];

/** The CREATE TABLE for each dialect. The text order is fixed so a run gives the same answers on every computer. */
function create(dialect: Dialect): string {
  if (dialect === 'mysql') {
    const t = 'VARCHAR(255)';
    return (
      'CREATE TABLE people (id BIGINT PRIMARY KEY, name ' + t + ', email ' + t + ', team ' + t + ', status ' + t + ', city ' + t + ', desk ' + t +
      ', age INT, score DECIMAL(24,6), joined DATE, remote BOOLEAN, note ' + t + ') DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_0900_ai_ci'
    );
  }
  if (dialect === 'postgres') {
    const t = 'TEXT COLLATE "und-x-icu"';
    return 'CREATE TABLE people (id BIGINT PRIMARY KEY, name ' + t + ', email ' + t + ', team ' + t + ', status ' + t + ', city ' + t + ', desk ' + t + ', age INTEGER, score NUMERIC(24,6), joined DATE, remote BOOLEAN, note ' + t + ')';
  }
  return 'CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT, email TEXT, team TEXT, status TEXT, city TEXT, desk TEXT, age INTEGER, score NUMERIC, joined TEXT, remote INTEGER, note TEXT)';
}

function rowValues(row: Record<string, unknown>, dialect: Dialect): unknown[] {
  return COLUMNS.map((c) => {
    const v = row[c] ?? null;
    if (c === 'remote' && v !== null && dialect !== 'postgres') return v ? 1 : 0;
    return v;
  });
}

async function fill(db: Db): Promise<void> {
  await db.all('DROP TABLE IF EXISTS people', []);
  await db.all(create(db.dialect), []);
  const marks = COLUMNS.map((_, i) => (db.dialect === 'postgres' ? '$' + (i + 1) : '?')).join(', ');
  for (const row of people) await db.all('INSERT INTO people (' + COLUMNS.join(', ') + ') VALUES (' + marks + ')', rowValues(row, db.dialect));
}

export async function openSqlite(): Promise<Db> {
  const { DatabaseSync } = await import('node:sqlite');
  const conn = new DatabaseSync(':memory:');
  const db: Db = {
    dialect: 'sqlite',
    async all(sql, values) {
      const stmt = conn.prepare(sql);
      stmt.setReadBigInts(true); // SQLite keeps whole numbers up to 19 digits; plain JS numbers stop at 16
      if (/^\s*select/i.test(sql)) return stmt.all(...(values as never[])) as Record<string, unknown>[];
      stmt.run(...(values as never[]));
      return [];
    },
    async close() {
      conn.close();
    },
  };
  await fill(db);
  return db;
}

export async function openMysql(url: string): Promise<Db> {
  const mysql = await import('mysql2/promise');
  const conn = await mysql.createConnection({ uri: url, charset: 'utf8mb4_0900_ai_ci', allowPublicKeyRetrieval: true }) // a test database on this computer or in CI;
  const db: Db = {
    dialect: 'mysql',
    async all(sql, values) {
      // execute() sends a real prepared statement, so the values travel apart from the SQL text, as in production.
      const [rows] = values.length > 0 ? await conn.execute(sql, values as never[]) : await conn.query(sql);
      return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
    },
    async close() {
      await conn.end();
    },
  };
  await fill(db);
  return db;
}

export async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const db: Db = {
    dialect: 'postgres',
    async all(sql, values) {
      const result = await client.query(sql, values as never[]);
      return result.rows;
    },
    async close() {
      await client.end();
    },
  };
  await fill(db);
  return db;
}

/** The databases this run can reach. In CI, PLAIDGRID_REQUIRE_DBS=1 makes a missing address an error instead of a skip. */
export function wanted(): { dialect: Dialect; open: () => Promise<Db>; missing?: string }[] {
  const out: { dialect: Dialect; open: () => Promise<Db>; missing?: string }[] = [{ dialect: 'sqlite', open: openSqlite }];
  const my = process.env.PLAIDGRID_MYSQL;
  const pgUrl = process.env.PLAIDGRID_POSTGRES;
  out.push({ dialect: 'mysql', open: () => openMysql(my!), missing: my ? undefined : 'PLAIDGRID_MYSQL is not set' });
  out.push({ dialect: 'postgres', open: () => openPostgres(pgUrl!), missing: pgUrl ? undefined : 'PLAIDGRID_POSTGRES is not set' });
  return out;
}
