// SPDX-License-Identifier: MIT
// @plaidgrid/angular: <plaid-table>, the web table as an Angular component. @plaidgrid/dom draws the table and the cards and
// keeps them in step with the core; Angular holds the core table, the inputs and your own cells, written as
// <ng-template plaidCell="name">, which are moved into the cells they belong to.

import { afterNextRender, ChangeDetectionStrategy, Component, ContentChildren, Directive, effect, ElementRef, EventEmitter, inject, Input, Output, signal, TemplateRef, ViewChild, ViewContainerRef } from '@angular/core';
import type { AfterContentChecked, DoCheck, EmbeddedViewRef, OnChanges, OnDestroy, OnInit, QueryList, SimpleChanges } from '@angular/core';
import { createTable } from '@plaidgrid/core';
import type { CellView, Change, DefinedTable, PagingMode, QueryInput, RemoteSource, RowView, ServerResponse, Source, Table, TableOptions, TableSpec } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import type { FilterMenu, Layout, Messages, Mounted, MountOptions } from '@plaidgrid/dom';

export type { FilterMenu, Layout, Messages } from '@plaidgrid/dom';

/** What <ng-template plaidCell> is given: let-row (or let-row="row") and let-cell="cell". */
export interface PlaidCellContext<Row = any> {
  $implicit: Row;
  row: Row;
  cell: CellView;
}

/** Your own content for the cells of one column: <ng-template plaidCell="name" let-row>{{ row.name }}</ng-template> */
@Directive({ selector: 'ng-template[plaidCell]' })
export class PlaidCell {
  /** The column id. */
  @Input({ required: true }) plaidCell!: string;
  readonly template = inject<TemplateRef<PlaidCellContext>>(TemplateRef);

  static ngTemplateContextGuard(_directive: PlaidCell, _context: unknown): _context is PlaidCellContext {
    return true;
  }
}

/** A switch that also reads as on when written as a bare attribute, and keeps "not given" as not given. */
export function plaidFlag(value: boolean | string | null | undefined): boolean | undefined {
  return value === undefined || value === null ? undefined : value !== false && value !== 'false';
}

/** The same for `filters`, which also takes how the filter form works. */
export function plaidFilters(value: boolean | string | FilterMenu | null | undefined): boolean | FilterMenu | undefined {
  return typeof value === 'object' && value !== null ? value : plaidFlag(value);
}

/** The settings of the web table that are passed on as they are; a change draws the table again, with its state kept. */
const SETTINGS = ['messages', 'locale', 'syncUrl', 'selectable', 'filters', 'columnsMenu', 'pageSizes', 'valueLabels', 'unstyled', 'classes', 'cardBelow', 'layout', 'cardHeading', 'fallbackLink', 'editing', 'dragColumns', 'endless'] as const;

const text = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => (typeof v === 'function' ? 'ƒ' : v)) ?? '';

/**
 * The whole table: search box, filters, columns menu, sorting, selection, pager, editing and cards on a narrow screen. From a
 * definition and rows (or load for rows from a server), or from a table made with createTable().
 */
@Component({
  selector: 'plaid-table',
  template: '<div #box></div><ng-container #outlet></ng-container>',
  host: { style: 'display: block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaidTable<Row = any> implements OnChanges, OnInit, DoCheck, AfterContentChecked, OnDestroy {
  /** A table of your own, from createTable(); then spec, rows and the other table options are left to it. */
  @Input() table?: Table<Row>;
  /** The table definition, or what defineTable() made of it. */
  @Input() spec?: DefinedTable | TableSpec;
  /** The rows, all in the page. A new array with a changed row in it shows the change. */
  @Input() rows?: readonly Row[];
  /** Asks a server for one page, with the query in format v1. During a server render it is not called. */
  @Input() load?: RemoteSource<Row>['load'];
  @Input() source?: Source<Row>;
  /** Server rows: the answer for the first page, when the server already sent it. */
  @Input() answer?: ServerResponse<Row>;
  @Input() locale?: string;
  @Input() read?: Partial<Record<string, (row: Row) => unknown>>;
  @Input() memoryLimit?: number;
  @Input() paging?: PagingMode;
  /** The state the table starts with, as toQuery() wrote it. */
  @Input() query?: QueryInput;
  /** Stores a change to an editable column. Write it as an arrow function property, so that `this` stays yours. */
  @Input() save?: TableOptions<Row>['save'];
  @Input({ required: true }) caption!: string;
  @Input() messages?: 'en' | 'id' | Partial<Messages>;
  @Input({ transform: plaidFlag }) syncUrl?: boolean;
  @Input({ transform: plaidFlag }) selectable?: boolean;
  @Input({ transform: plaidFilters }) filters?: boolean | FilterMenu;
  @Input({ transform: plaidFlag }) columnsMenu?: boolean;
  @Input() pageSizes?: number[];
  @Input() valueLabels?: Record<string, Record<string, string>>;
  @Input({ transform: plaidFlag }) unstyled?: boolean;
  @Input() classes?: MountOptions<Row>['classes'];
  @Input() cardBelow?: number;
  @Input() layout?: Layout | 'auto';
  @Input() cardHeading?: 2 | 3 | 4 | 5 | 6;
  @Input() fallbackLink?: MountOptions<Row>['fallbackLink'];
  @Input({ transform: plaidFlag }) editing?: boolean;
  /** Which cells can be edited, for the screen only: the server still has to check. */
  @Input() canEdit?: (row: Row, column: string) => boolean;
  @Input({ transform: plaidFlag }) dragColumns?: boolean;
  @Input({ transform: plaidFlag }) endless?: boolean;

  /** After a change is stored. */
  @Output() readonly edit = new EventEmitter<Change<Row>>();
  /** A row was clicked; rows open on a click only when this has a listener. */
  @Output() readonly rowActivate = new EventEmitter<RowView<Row>>();

  /** @internal */
  @ContentChildren(PlaidCell) cells?: QueryList<PlaidCell>;
  /** @internal */
  @ViewChild('box', { static: true }) box!: ElementRef<HTMLDivElement>;
  /** @internal */
  @ViewChild('outlet', { static: true, read: ViewContainerRef }) outlet!: ViewContainerRef;

  private core?: Table<Row>;
  private owned = false;
  private mounted: Mounted<Row> | null = null;
  private host: HTMLElement | null = null;
  private stop: (() => void) | null = null;
  private views: { view: EmbeddedViewRef<PlaidCellContext>; element: HTMLElement }[] = [];
  private ready = false;
  private waiting: (() => void)[] = [];
  private sweepQueued = false;
  private focused: string | null = null;
  private shownRows: readonly Row[] = [];
  private settingsKey = '';
  private columnsKey = '';
  private answers: string | null = null;
  private readonly drawn = signal(0);

  constructor() {
    // runs in the browser only, once the inputs and templates are in
    afterNextRender(() => {
      this.ready = true;
      for (const go of this.waiting.splice(0)) go();
      this.draw();
    });
    // canEdit is asked when rows are drawn: this notices when its answers change, signals it reads included
    effect(() => {
      this.drawn();
      this.checkAnswers();
    });
  }

  /** The core table, such as for setSearch() or refresh(). */
  getTable(): Table<Row> {
    return this.core!;
  }

  /** 'table' or 'cards', as on screen now. */
  getLayout(): Layout | undefined {
    return this.mounted?.layout();
  }

  /** Draws the rows again. */
  redraw(): void {
    this.mounted?.redraw();
  }

  ngOnInit(): void {
    this.setTable();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.core) return; // the first inputs: ngOnInit makes the table
    const spec = changes['spec'];
    if (changes['table'] || (!this.table && (changes['locale'] || (spec && text(spec.previousValue) !== text(spec.currentValue))))) {
      this.remove();
      this.setTable(this.core);
      if (this.ready) this.draw();
      return;
    }
    if (changes['rows'] && !this.table) this.showRows();
    if (!this.mounted) return;
    if (this.settings() !== this.settingsKey) {
      this.remove();
      this.draw();
    } else if (changes['caption']) {
      for (const e of Array.from(this.host!.querySelectorAll('caption, .pg-cards-caption'))) if (e.textContent !== this.caption) e.textContent = this.caption;
    }
  }

  ngDoCheck(): void {
    this.checkAnswers();
  }

  ngAfterContentChecked(): void {
    if (!this.mounted || this.columnIds().join() === this.columnsKey) return;
    this.columnsKey = this.columnIds().join();
    queueMicrotask(() => {
      if (!this.mounted) return;
      this.remove();
      this.draw();
    });
  }

  ngOnDestroy(): void {
    this.ready = false;
    this.waiting = [];
    this.remove();
    if (this.owned) this.core?.destroy();
  }

  /** Takes the given table, or makes one, carrying the state of the one before over. */
  private setTable(before?: Table<Row>): void {
    const owned = this.owned;
    this.core = this.table ?? this.makeTable(before);
    this.owned = !this.table;
    this.shownRows = (this.rows ?? []).slice();
    if (before && owned && before !== this.core) before.destroy();
  }

  private makeTable(before?: Table<Row>): Table<Row> {
    if (this.spec === undefined) throw new TypeError('<plaid-table> needs [spec], or a [table] of your own');
    if (this.rows === undefined && this.load === undefined && this.source === undefined) throw new TypeError('A table needs rows, load or source');
    const rows = (): readonly Row[] => this.rows ?? [];
    const local: Source<Row> = {
      kind: 'local',
      get rows() {
        return rows();
      },
    };
    const made = createTable<Row>({
      spec: this.spec,
      source: this.source ?? (this.rows !== undefined ? local : { kind: 'remote', load: (query, signal) => this.ask(query, signal) }),
      locale: this.locale,
      read: this.read,
      memoryLimit: this.memoryLimit,
      save: this.save ? (change) => this.save!(change) : undefined,
      ...(before ? {} : { paging: this.paging, query: this.query, answer: this.answer }),
    });
    if (before) {
      made.setState(before.getState());
      const picked = before.getSelection();
      if (picked.allMatching) made.selectAllMatching();
      const ids = picked.allMatching ? picked.except : picked.ids;
      if (ids.length > 0) made[picked.allMatching ? 'unselect' : 'select'](ids);
    }
    return made;
  }

  /** Server rows are asked for once the table is on the page: a server render asks nothing. */
  private async ask(query: string, signal: AbortSignal | undefined): Promise<ServerResponse<Row>> {
    if (!this.ready) await new Promise<void>((go) => this.waiting.push(go));
    if (signal?.aborted) throw Object.assign(new Error('The request was stopped'), { name: 'AbortError' });
    return this.load!(query, signal);
  }

  private showRows(): void {
    const next = this.rows ?? [];
    // [rows]="list.filter(...)" is a new array on every check; it is news only when a row in it is
    if (next.length === this.shownRows.length && next.every((r, i) => r === this.shownRows[i])) return;
    this.shownRows = next.slice();
    this.core!.refresh();
  }

  private columnIds(): string[] {
    return Array.from(new Set((this.cells?.toArray() ?? []).map((c) => c.plaidCell))).sort();
  }

  private settings(): string {
    return text([...SETTINGS.map((k) => this[k]), this.rowActivate.observed]);
  }

  private options(): MountOptions<Row> {
    const given: Record<string, unknown> = {};
    for (const key of SETTINGS) if (this[key] !== undefined) given[key] = this[key];
    return {
      ...(given as Partial<MountOptions<Row>>),
      caption: this.caption,
      canEdit: this.canEdit ? (row, column) => !!this.canEdit!(row, column) : undefined,
      onEdit: (change) => this.edit.emit(change),
      onRowActivate: this.rowActivate.observed ? (row) => this.rowActivate.emit(row) : undefined,
      render: Object.fromEntries(this.columnIds().map((id) => [id, (cell: CellView, row: Row) => this.cellHost(id, cell, row)])),
    };
  }

  /** A template drawn for one cell, its nodes moved into a box of their own that the web table puts in the cell. */
  private cellHost(column: string, cell: CellView, row: Row): Node | string {
    const template = this.cells?.find((c) => c.plaidCell === column)?.template;
    if (!template) return cell.text;
    const element = this.host!.ownerDocument.createElement('span');
    element.style.display = 'contents';
    const view = this.outlet.createEmbeddedView(template, { $implicit: row, row, cell });
    view.detectChanges();
    for (const node of view.rootNodes) element.appendChild(node as Node);
    this.views.push({ view, element });
    if (!this.sweepQueued) {
      this.sweepQueued = true;
      queueMicrotask(() => this.sweep());
    }
    return element;
  }

  /** Lets go of the templates whose cells are gone. */
  private sweep(): void {
    this.sweepQueued = false;
    this.views = this.views.filter(({ view, element }) => {
      if (this.box.nativeElement.contains(element)) return true;
      view.destroy();
      return false;
    });
  }

  private draw(): void {
    const box = this.box.nativeElement;
    const host = box.ownerDocument.createElement('div');
    box.append(host);
    this.host = host;
    this.settingsKey = this.settings();
    this.columnsKey = this.columnIds().join();
    this.mounted = mount(host, this.core!, this.options());
    if (this.focused !== null) {
      for (const el of Array.from(host.querySelectorAll<HTMLElement>('[data-pg-key]'))) if (el.getAttribute('data-pg-key') === this.focused && el.closest('[hidden]') === null) el.focus({ preventScroll: true });
    }
    // the web table heard of each change first, so its new cells are in place by now
    this.stop = this.core!.subscribe(() => {
      this.sweep();
      this.drawn.update((n) => n + 1);
    });
    this.answers = null;
    this.drawn.update((n) => n + 1);
  }

  private remove(): void {
    const active = this.host?.ownerDocument.activeElement;
    this.focused = active && this.host?.contains(active) ? active.getAttribute('data-pg-key') : null;
    this.stop?.();
    this.stop = null;
    this.mounted?.destroy();
    this.mounted = null;
    this.host?.remove();
    this.host = null;
    for (const { view } of this.views) view.destroy();
    this.views = [];
  }

  private checkAnswers(): void {
    const canEdit = this.canEdit;
    if (!canEdit || !this.mounted) return;
    const view = this.core!.view();
    const answers = view.rows.map((r) => view.headers.map((h) => (h.editable ? (canEdit(r.row, h.id) ? '1' : '0') : '')).join('')).join();
    if (this.answers !== null && answers !== this.answers) queueMicrotask(() => this.mounted?.redraw());
    this.answers = answers;
  }
}
