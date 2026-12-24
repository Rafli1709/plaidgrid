// SPDX-License-Identifier: MIT
// <PlaidTable>: the web table as a React component. @plaidgrid/dom draws the table and the cards and keeps them in step with the
// core, as on any page; React holds the core table, the options and the content of your own cells.

'use client';

import { createElement, forwardRef, Fragment, useImperativeHandle, useRef, useState } from 'react';
import type { ForwardedRef, HTMLAttributes, ReactElement, ReactNode, RefAttributes } from 'react';
import type { CellView, Table } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import type { Mounted, MountOptions } from '@plaidgrid/dom';
import { type PlaidTableOptions, useTable } from './table.ts';
import { contentOf, following, useBrowserLayoutEffect, useLatest } from './latest.ts';
import { PortalLayer, createPortals } from './portals.ts';

interface OwnProps<Row> extends Omit<MountOptions<Row>, 'render'> {
  /** React content for the cells of a column, by column id. It follows your state like any other part of the page. */
  render?: Partial<Record<string, (cell: CellView, row: Row) => ReactNode>>;
}

type TableKeys = 'spec' | 'rows' | 'load' | 'source' | 'answer' | 'read' | 'memoryLimit' | 'paging' | 'query' | 'save';

/** Either a table of your own (from usePlaidTable), or the definition, the rows and the other options of usePlaidTable. */
export type PlaidTableProps<Row> = OwnProps<Row> &
  Omit<HTMLAttributes<HTMLDivElement>, keyof OwnProps<Row> | 'children' | 'dangerouslySetInnerHTML'> &
  ((PlaidTableOptions<Row> & { table?: undefined }) | ({ table: Table<Row> } & { [K in TableKeys]?: undefined }));

const TABLE: readonly string[] = ['table', 'spec', 'rows', 'load', 'source', 'answer', 'read', 'memoryLimit', 'paging', 'query', 'save'];
const SETTINGS = [
  'messages', 'locale', 'syncUrl', 'selectable', 'filters', 'columnsMenu', 'pageSizes', 'valueLabels', 'onRowActivate', 'unstyled', 'classes', 'cardBelow', 'layout',
  'cardHeading', 'fallbackLink', 'editing', 'canEdit', 'onEdit', 'dragColumns', 'endless',
] as const;

interface Cell<Row> {
  cell: CellView;
  row: Row;
}

/** A caption can hold a number that changes; the words change in place, so nobody's typing is interrupted. */
function writeCaption(element: HTMLElement, caption: string): void {
  for (const e of Array.from(element.querySelectorAll('caption, .pg-cards-caption'))) if (e.textContent !== caption) e.textContent = caption;
}

function TableOnPage<Row>({ table, props, outer }: { table: Table<Row>; props: PlaidTableProps<Row>; outer: ForwardedRef<Mounted<Row>> }): ReactElement {
  const latest = useLatest(props);
  const box = useRef<HTMLDivElement>(null);
  const mounted = useRef<Mounted<Row> | null>(null);
  const focus = useRef<string | null>(null);
  const [portals] = useState(() => createPortals<Cell<Row>>());
  const render = props.render ?? {};
  const own = Object.keys(render).filter((id) => render[id] !== undefined).sort();
  const key = contentOf([...SETTINGS.map((k) => contentOf(props[k])), own]);

  useBrowserLayoutEffect(() => {
    const now = latest.current;
    const settings: Record<string, unknown> = {};
    for (const k of SETTINGS) if (now[k] !== undefined) settings[k] = following(now[k] as unknown, () => latest.current[k]);
    const host = box.current!.ownerDocument.createElement('div');
    box.current!.append(host);
    const drawn = mount(host, table, {
      ...settings,
      caption: now.caption,
      render: Object.fromEntries(own.map((id) => [id, (cell: CellView, row: Row) => portals.host(host.ownerDocument, { cell, row })])),
    });
    mounted.current = drawn;
    if (focus.current !== null) for (const e of Array.from(host.querySelectorAll<HTMLElement>('[data-pg-key]'))) if (e.getAttribute('data-pg-key') === focus.current && e.closest('[hidden]') === null) e.focus({ preventScroll: true });
    portals.commit();
    // The web table heard of each change first, so its new cells are in place by now.
    const stop = table.subscribe(() => portals.commit());
    return () => {
      const at = host.ownerDocument.activeElement;
      focus.current = at && host.contains(at) ? at.getAttribute('data-pg-key') : null;
      mounted.current = null;
      stop();
      drawn.destroy();
      host.remove();
      portals.commit();
    };
    // Everything the web table is made of is in key; the functions follow the newest render.
  }, [table, key]);

  useBrowserLayoutEffect(() => writeCaption(box.current!, props.caption), [table, key, props.caption]);
  // canEdit is asked when rows are drawn: when its answers change (a signed-in role, say), the rows are drawn again
  const answered = useRef('');
  useBrowserLayoutEffect(() => {
    const ask = props.canEdit;
    if (!ask || !mounted.current) return;
    const view = table.view();
    const answers = view.rows.map((r) => view.headers.map((x) => (x.editable ? (ask(r.row, x.id) ? '1' : '0') : '')).join('')).join();
    const before = answered.current;
    answered.current = answers;
    if (before !== '' && before !== answers) mounted.current.redraw();
  });
  useImperativeHandle(outer, () => mounted.current!, [table, key]);

  const attributes: Record<string, unknown> = { ...props };
  for (const k of [...TABLE, ...SETTINGS, 'caption', 'render']) delete attributes[k];
  return createElement(
    Fragment,
    null,
    createElement('div', { ...attributes, ref: box }),
    createElement(PortalLayer<Cell<Row>>, { portals, draw: ({ cell, row }) => render[cell.id]?.(cell, row) ?? null }),
  );
}

function WithRows<Row>({ props, outer }: { props: PlaidTableProps<Row> & { table?: undefined }; outer: ForwardedRef<Mounted<Row>> }): ReactElement {
  return createElement(TableOnPage<Row>, { table: useTable(props as PlaidTableOptions<Row>), props, outer });
}

/**
 * The whole table: search box, filters, columns menu, sorting, selection, pager, and cards on a narrow screen. From a definition
 * and rows, or from a table made with usePlaidTable(). The ref gives what mount() returns: the core table and the layout on screen.
 */
export const PlaidTable = forwardRef(function PlaidTable<Row>(props: PlaidTableProps<Row>, ref: ForwardedRef<Mounted<Row>>) {
  return props.table ? createElement(TableOnPage<Row>, { table: props.table, props, outer: ref }) : createElement(WithRows<Row>, { props: props as PlaidTableProps<Row> & { table?: undefined }, outer: ref });
}) as <Row>(props: PlaidTableProps<Row> & RefAttributes<Mounted<Row>>) => ReactElement | null;
