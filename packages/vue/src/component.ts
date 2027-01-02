// SPDX-License-Identifier: MIT
// <PlaidTable>: the web table as a Vue component. @plaidgrid/dom draws the table and the cards and keeps them in step with the
// core, as on any page; Vue holds the core table, the options and your own cells (the #cell-<column> slots), which are sent
// into the cells with Teleport.

import { computed, defineComponent, effectScope, getCurrentInstance, h, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, Teleport, watch } from 'vue';
import type { PropType, VNode } from 'vue';
import type { CellView, Change, DefinedTable, PagingMode, QueryInput, RemoteSource, RowView, ServerResponse, Source, Table, TableOptions, TableSpec } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import type { FilterMenu, Layout, Messages, Mounted, MountOptions } from '@plaidgrid/dom';
import { usePlaidTable } from './composable.ts';

type Row = Record<string, unknown>;

/** What a #cell-<column> slot is given. */
export interface CellSlot<R = Row> {
  cell: CellView;
  row: R;
}

export interface PlaidTableProps<R = Row> {
  /** A table of your own, from usePlaidTable(); then the table options below are left to it. */
  table?: Table<R>;
  spec?: DefinedTable | TableSpec;
  rows?: readonly R[];
  load?: RemoteSource<R>['load'];
  source?: Source<R>;
  answer?: ServerResponse<R>;
  locale?: string;
  read?: Partial<Record<string, (row: R) => unknown>>;
  memoryLimit?: number;
  paging?: PagingMode;
  query?: QueryInput;
  save?: TableOptions<R>['save'];
  caption: string;
  messages?: 'en' | 'id' | Partial<Messages>;
  syncUrl?: boolean;
  selectable?: boolean;
  filters?: boolean | FilterMenu;
  columnsMenu?: boolean;
  pageSizes?: number[];
  valueLabels?: Record<string, Record<string, string>>;
  unstyled?: boolean;
  classes?: MountOptions<R>['classes'];
  cardBelow?: number;
  layout?: Layout | 'auto';
  cardHeading?: 2 | 3 | 4 | 5 | 6;
  fallbackLink?: MountOptions<R>['fallbackLink'];
  editing?: boolean;
  canEdit?: (row: R, column: string) => boolean;
  dragColumns?: boolean;
  endless?: boolean;
  /** @edit: after a change is stored. */
  onEdit?: (change: Change<R>) => void;
  /** @row-activate: rows open on a click, only when this listener is given. */
  onRowActivate?: (row: RowView<R>) => void;
}

/** The settings of the web table that are passed on as they are; a change draws the table again, with its state kept. */
const SETTINGS = ['messages', 'locale', 'syncUrl', 'selectable', 'filters', 'columnsMenu', 'pageSizes', 'valueLabels', 'unstyled', 'classes', 'cardBelow', 'layout', 'cardHeading', 'fallbackLink', 'editing', 'dragColumns', 'endless'] as const;

interface Portal {
  key: number;
  element: HTMLElement;
  column: string;
  cell: CellView;
  row: Row;
}

const text = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => (typeof v === 'function' ? 'ƒ' : v)) ?? '';

// Vue turns an absent boolean prop into false: these say "absent" so that the web table's own default stands
const flag = { type: Boolean, default: undefined };

const Component = defineComponent({
  name: 'PlaidTable',
  inheritAttrs: false,
  props: {
    table: Object as PropType<Table<Row>>,
    spec: Object as PropType<DefinedTable | TableSpec>,
    rows: Array as PropType<readonly Row[]>,
    load: Function as PropType<RemoteSource<Row>['load']>,
    source: Object as PropType<Source<Row>>,
    answer: Object as PropType<ServerResponse<Row>>,
    locale: String,
    read: Object as PropType<Partial<Record<string, (row: Row) => unknown>>>,
    memoryLimit: Number,
    paging: String as PropType<PagingMode>,
    query: [String, Object] as PropType<QueryInput>,
    save: Function as PropType<TableOptions<Row>['save']>,
    caption: { type: String, required: true as const },
    messages: [String, Object] as PropType<'en' | 'id' | Partial<Messages>>,
    syncUrl: flag,
    selectable: flag,
    filters: { type: [Boolean, Object] as PropType<boolean | FilterMenu>, default: undefined },
    columnsMenu: flag,
    pageSizes: Array as PropType<number[]>,
    valueLabels: Object as PropType<Record<string, Record<string, string>>>,
    unstyled: flag,
    classes: Object as PropType<MountOptions<Row>['classes']>,
    cardBelow: Number,
    layout: String as PropType<Layout | 'auto'>,
    cardHeading: Number as PropType<2 | 3 | 4 | 5 | 6>,
    fallbackLink: { type: [Boolean, Function] as PropType<MountOptions<Row>['fallbackLink']>, default: undefined },
    editing: flag,
    canEdit: Function as PropType<(row: Row, column: string) => boolean>,
    dragColumns: flag,
    endless: flag,
    onEdit: Function as PropType<(change: Change<Row>) => void>,
    onRowActivate: Function as PropType<(row: RowView<Row>) => void>,
  },
  setup(props, { attrs, slots, expose }) {
    const instance = getCurrentInstance()!;
    const box = ref<HTMLDivElement>();
    let scope = effectScope();
    let table!: Table<Row>;

    function makeTable(from?: Table<Row>): void {
      if (props.table) {
        table = props.table;
        return;
      }
      scope = effectScope();
      table = scope.run(
        () =>
          usePlaidTable<Row>({
            spec: props.spec!,
            rows: props.rows !== undefined ? () => props.rows! : undefined,
            load: props.load ? (query, signal) => props.load!(query, signal) : undefined,
            source: props.source,
            answer: props.answer,
            locale: props.locale,
            read: props.read,
            memoryLimit: props.memoryLimit,
            paging: props.paging,
            query: props.query,
            save: props.save ? (change) => props.save!(change) : undefined,
            from,
          }).table,
      )!;
    }
    makeTable();

    // ---- the slots' content, sent into the cells the web table draws
    const portals = shallowRef<Portal[]>([]);
    let fresh: Portal[] = [];
    let made = 0;
    let queued = false;
    function hostFor(doc: Document, cell: CellView, row: Row): HTMLElement {
      const element = doc.createElement('span');
      element.style.display = 'contents';
      fresh.push({ key: ++made, element, column: cell.id, cell, row });
      if (!queued) {
        queued = true;
        queueMicrotask(commit);
      }
      return element;
    }
    function commit(): void {
      queued = false;
      const next = [...portals.value, ...fresh].filter((p) => box.value?.contains(p.element));
      fresh = [];
      if (next.length !== portals.value.length || next.some((p, i) => p !== portals.value[i])) portals.value = next;
    }
    const slotColumns = () => Object.keys(slots).filter((name) => name.startsWith('cell-')).map((name) => name.slice(5)).sort();

    // ---- the web table
    let mounted: Mounted<Row> | null = null;
    let host: HTMLElement | null = null;
    let stop: (() => void) | null = null;
    let focus: string | null = null;
    let drawnSlots = '';
    const changes = shallowRef(0); // bumped by each change of the table, for canEdit
    function options(): MountOptions<Row> {
      const out: Record<string, unknown> = {};
      for (const key of SETTINGS) if (props[key] !== undefined) out[key] = props[key];
      const vnodeProps = instance.vnode.props ?? {};
      return {
        ...(out as Partial<MountOptions<Row>>),
        caption: props.caption,
        canEdit: props.canEdit ? (row, column) => !!props.canEdit!(row, column) : undefined,
        onEdit: (change) => props.onEdit?.(change),
        onRowActivate: vnodeProps.onRowActivate ? (row) => props.onRowActivate?.(row) : undefined,
        render: Object.fromEntries(slotColumns().map((column) => [column, (cell: CellView, row: Row) => hostFor(box.value!.ownerDocument, cell, row)])),
      };
    }
    function draw(): void {
      host = box.value!.ownerDocument.createElement('div');
      box.value!.append(host);
      drawnSlots = slotColumns().join();
      mounted = mount(host, table, options());
      if (focus !== null) for (const el of Array.from(host.querySelectorAll<HTMLElement>('[data-pg-key]'))) if (el.getAttribute('data-pg-key') === focus && el.closest('[hidden]') === null) el.focus({ preventScroll: true });
      stop = table.subscribe(() => {
        changes.value++;
        commit(); // the web table heard of the change first, so its new cells are in place
      });
      commit();
    }
    function remove(): void {
      const at = host?.ownerDocument.activeElement;
      focus = at && host?.contains(at) ? at.getAttribute('data-pg-key') : null;
      stop?.();
      mounted?.destroy();
      host?.remove();
      mounted = null;
      host = null;
      portals.value = [];
      fresh = [];
    }
    onMounted(draw);
    onBeforeUnmount(() => {
      remove();
      scope.stop();
    });
    // a new definition or locale, or a new table of your own, makes a new table that carries the state over
    watch(
      [() => props.table, () => text(props.spec), () => props.locale],
      () => {
        const from = table;
        const old = scope;
        remove();
        makeTable(props.table ? undefined : from);
        old.stop();
        draw();
      },
      { flush: 'post' },
    );
    const settings = computed(() => text(SETTINGS.filter((k) => k !== 'locale').map((k) => props[k])));
    watch(
      settings,
      () => {
        remove();
        draw();
      },
      { flush: 'post' },
    );
    watch(
      () => props.caption,
      (caption) => {
        for (const e of Array.from(host?.querySelectorAll('caption, .pg-cards-caption') ?? [])) if (e.textContent !== caption) e.textContent = caption;
      },
      { flush: 'post' },
    );
    // canEdit is asked when rows are drawn: when its answers change (a role, a row's state), the rows are drawn again
    watch(
      () => {
        if (!props.canEdit || changes.value < 0) return '';
        const view = table.view();
        return view.rows.map((r) => view.headers.map((x) => (x.editable ? (props.canEdit!(r.row, x.id) ? '1' : '0') : '')).join('')).join();
      },
      () => mounted?.redraw(),
      { flush: 'post' },
    );
    onUpdated(() => {
      if (mounted && slotColumns().join() !== drawnSlots) {
        remove();
        draw();
      }
    });

    expose({
      /** The core table. */
      get table() {
        return table;
      },
      layout: () => mounted?.layout(),
      redraw: () => mounted?.redraw(),
    });

    return (): VNode[] => [
      h('div', { ...attrs, ref: box, key: 'box' }),
      ...portals.value.map((p) => h(Teleport, { to: p.element, key: p.key }, slots['cell-' + p.column]?.({ cell: p.cell, row: p.row } satisfies CellSlot) ?? [])),
    ];
  },
});

/** What a ref on <PlaidTable> gives. */
export interface PlaidTableHandle<R = Row> {
  readonly table: Table<R>;
  layout(): Layout | undefined;
  redraw(): void;
}

/**
 * The whole table: search box, filters, columns menu, sorting, selection, pager, editing and cards on a narrow screen. From a
 * definition and rows, or from a table made with usePlaidTable(). Your own cells are #cell-<column> slots, given { cell, row }.
 */
export const PlaidTable = Component as unknown as new <R = Row>(
  props: PlaidTableProps<R> & Record<string, unknown>,
) => PlaidTableHandle<R> & {
  $props: PlaidTableProps<R> & Record<string, unknown>;
  $slots: { [slot: `cell-${string}`]: (args: CellSlot<R>) => unknown };
};
