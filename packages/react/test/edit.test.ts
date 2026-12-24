// SPDX-License-Identifier: MIT
// Editing and pinned columns through <PlaidTable>: the newest save and canEdit, React content in edited cells, new rows.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { $, React, act, click, complaints, h, names, page, people, settle, spec } from './helpers.ts';
import type { Row } from './helpers.ts';
import type { CellView, TableSpec } from '@plaidgrid/core';
import type { Mounted, PlaidTableProps } from '@plaidgrid/react';

const { PlaidTable } = await import('@plaidgrid/react');

afterEach(() => {
  assert.deepEqual(complaints.splice(0), [], 'React has nothing to say');
});

const editable: TableSpec = { ...spec, columns: spec.columns.map((c) => (c.id === 'id' ? c : { ...c, editable: true })) };
const table = (props: Partial<PlaidTableProps<Row>> = {}) => h(PlaidTable<Row>, { spec: editable, rows: people, caption: 'People', locale: 'en-US', ...props } as PlaidTableProps<Row>);
const pencil = (root: ParentNode, id: number, column: string) => $(root, '[data-pg-key="edit:' + column + ':' + id + '"]');
const input = (root: ParentNode) => $(root, '[data-pg-key="editor-input"]');

async function change(root: ParentNode, value: string): Promise<void> {
  const field = input(root);
  await act(async () => {
    field.value = value;
    field.closest('form')!.dispatchEvent(new (field.ownerDocument.defaultView as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
  });
  await settle();
}

test('the newest save runs; React content in the cell shows the new value, and new rows win', async () => {
  const p = page();
  const sent: string[] = [];
  const draw = (who: string, rows: Row[] = people) =>
    p.draw(
      table({
        rows,
        save: (c) => void sent.push(who + ' ' + JSON.stringify(c.changes)),
        render: { name: (cell: CellView) => h('strong', null, cell.text + '!') },
      }),
    );
  await draw('first');
  await draw('second');
  await click(pencil(p.host, 1, 'name'));
  assert.equal(input(p.host).value, 'Ana');
  await change(p.host, 'Anna');
  assert.deepEqual(sent, ['second {"name":"Anna"}']);
  assert.equal(names(p.host)[0], 'Anna!');
  await draw('second');
  assert.equal(names(p.host)[0], 'Anna!', 'the same rows keep the edit');
  await draw('second', people.map((r) => ({ ...r })));
  assert.equal(names(p.host)[0], 'Ana!', 'new rows are the truth');
  await p.close();
});

test('canEdit follows the newest render: the buttons come and go with it', async () => {
  const p = page();
  const draw = (admin: boolean) => p.draw(table({ canEdit: () => admin }));
  await draw(false);
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 0);
  await draw(true);
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 4);
  await draw(false);
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 0);
  await p.close();
});

test('onEdit, the pinned columns of the definition, and redraw() on the ref', async () => {
  const p = page();
  const edits: unknown[] = [];
  const ref = React.createRef<Mounted<Row>>();
  let shout = '';
  await p.draw(
    table({
      ref,
      spec: { ...editable, columns: editable.columns.map((c) => (c.id === 'team' ? { ...c, pin: 'start' } : c)) },
      onEdit: (c) => edits.push(c.changes),
      render: { team: (cell: CellView) => cell.text + shout },
    } as Partial<PlaidTableProps<Row>>),
  );
  assert.ok($(p.host, 'th[data-pg-col="team"]').classList.contains('pg-pin-start'));
  await click(pencil(p.host, 1, 'name'));
  await change(p.host, 'Anna');
  assert.deepEqual(edits, [{ name: 'Anna' }]);
  shout = '?';
  await act(async () => ref.current!.redraw());
  assert.match($(p.host, 'tr[data-pg-id="1"] [data-pg-cell="team"]').textContent ?? '', /^red\?/);
  await p.close();
});
