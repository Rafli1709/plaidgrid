<!-- SPDX-License-Identifier: MIT -->
<!-- <PlaidTable>: the web table as a Svelte 5 component. @plaidgrid/dom draws the table and the cards and keeps them in step with
     the core; Svelte holds the core table, the options and your own cells, written as snippets named cell_<column>, which are
     moved into the cells they belong to. -->
<script>
  import { onDestroy, untrack } from 'svelte';
  import { createTable } from '@plaidgrid/core';
  import { mount } from '@plaidgrid/dom';

  let {
    table: given = undefined,
    spec = undefined,
    rows = undefined,
    load = undefined,
    source = undefined,
    answer = undefined,
    locale = undefined,
    read = undefined,
    memoryLimit = undefined,
    paging = undefined,
    query = undefined,
    save = undefined,
    caption,
    cells = undefined,
    canEdit = undefined,
    onedit = undefined,
    onrowactivate = undefined,
    messages = undefined,
    syncUrl = undefined,
    selectable = undefined,
    filters = undefined,
    columnsMenu = undefined,
    pageSizes = undefined,
    valueLabels = undefined,
    unstyled = undefined,
    classes = undefined,
    cardBelow = undefined,
    layout = undefined,
    cardHeading = undefined,
    fallbackLink = undefined,
    editing = undefined,
    dragColumns = undefined,
    endless = undefined,
    ...rest
  } = $props();

  const onServer = typeof window === 'undefined';
  const text = (value) => JSON.stringify(value, (_key, v) => (typeof v === 'function' ? 'ƒ' : v)) ?? '';

  // ---- the core table: a new definition or locale makes a new one, which carries the state over
  let made = null;
  function make(definition, forLocale) {
    if (rows === undefined && load === undefined && source === undefined) throw new TypeError('A table needs rows, load or source');
    const from = made;
    const local =
      source ??
      (rows !== undefined
        ? {
            kind: 'local',
            get rows() {
              return rows;
            },
          }
        : { kind: 'remote', load: onServer ? () => new Promise(() => {}) : (q, signal) => load(q, signal) });
    made = createTable({
      spec: definition,
      source: local,
      locale: forLocale,
      read,
      memoryLimit,
      save: save ? (change) => save(change) : undefined,
      ...(from ? {} : { paging, query, answer }),
    });
    if (from) {
      made.setState(from.getState());
      const picked = from.getSelection();
      if (picked.allMatching) made.selectAllMatching();
      const ids = picked.allMatching ? picked.except : picked.ids;
      if (ids.length > 0) made[picked.allMatching ? 'unselect' : 'select'](ids);
      from.destroy();
    }
    return made;
  }
  const core = $derived.by(() => {
    if (given) return given;
    const definition = spec;
    const forLocale = locale;
    return untrack(() => make(definition, forLocale));
  });

  // ---- rows: a new array, or a value changed inside a row, shows in the table
  let first = true;
  $effect(() => {
    if (given || rows === undefined) return;
    for (const row of rows) if (row && typeof row === 'object') Object.values(row);
    if (first) {
      first = false;
      return;
    }
    untrack(() => core.refresh());
  });

  // ---- the snippets' content, moved into the cells the web table draws
  let box = $state();
  let portals = $state.raw([]);
  let fresh = [];
  let count = 0;
  let queued = false;
  function hostFor(cell, row) {
    const element = box.ownerDocument.createElement('span');
    element.style.display = 'contents';
    fresh.push({ key: ++count, element, column: cell.id, cell, row });
    if (!queued) {
      queued = true;
      queueMicrotask(commit);
    }
    return element;
  }
  function commit() {
    queued = false;
    const next = [...portals, ...fresh].filter((p) => box?.contains(p.element));
    fresh = [];
    if (next.length !== portals.length || next.some((p, i) => p !== portals[i])) portals = next;
  }
  /** Puts a snippet's wrapper into its cell; Svelte takes it out again with the portal. */
  const into = (target) => (node) => {
    target.appendChild(node);
  };
  const snippetFor = (column) => cells?.[column] ?? rest['cell_' + column];
  const columns = $derived(
    [...new Set([...Object.keys(rest).filter((k) => k.startsWith('cell_')).map((k) => k.slice(5)), ...Object.keys(cells ?? {})])].sort().join(),
  );
  const attributes = $derived(Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('cell_') && k !== 'children')));

  // ---- the web table, drawn again when a setting changes; the newest functions are called
  let mounted = null;
  let ticks = $state(0);
  let focus = null;
  const settings = $derived(
    text([messages, syncUrl, selectable, filters, columnsMenu, pageSizes, valueLabels, unstyled, classes, cardBelow, layout, cardHeading, fallbackLink, editing, dragColumns, endless, !!onrowactivate]),
  );
  function draw(table) {
    const host = box.ownerDocument.createElement('div');
    box.appendChild(host);
    const options = {
      messages,
      locale,
      syncUrl,
      selectable,
      filters,
      columnsMenu,
      pageSizes,
      valueLabels,
      unstyled,
      classes,
      cardBelow,
      layout,
      cardHeading,
      fallbackLink,
      editing,
      dragColumns,
      endless,
    };
    for (const key of Object.keys(options)) if (options[key] === undefined) delete options[key];
    mounted = mount(host, table, {
      ...options,
      caption,
      canEdit: canEdit ? (row, column) => !!canEdit?.(row, column) : undefined,
      onEdit: (change) => onedit?.(change),
      onRowActivate: onrowactivate ? (row) => onrowactivate?.(row) : undefined,
      render: Object.fromEntries((columns ? columns.split(',') : []).map((column) => [column, hostFor])),
    });
    if (focus !== null) for (const el of host.querySelectorAll('[data-pg-key]')) if (el.getAttribute('data-pg-key') === focus && el.closest('[hidden]') === null) el.focus({ preventScroll: true });
    const stop = table.subscribe(() => {
      untrack(() => ticks++);
      commit(); // the web table heard of the change first, so its new cells are in place
    });
    commit();
    return () => {
      const at = host.ownerDocument.activeElement;
      focus = at && host.contains(at) ? at.getAttribute('data-pg-key') : null;
      stop();
      mounted.destroy();
      mounted = null;
      host.remove();
      fresh = [];
      portals = [];
    };
  }
  $effect(() => {
    const table = core;
    settings;
    columns;
    return untrack(() => draw(table));
  });

  $effect(() => {
    const words = caption;
    for (const e of box?.querySelectorAll('caption, .pg-cards-caption') ?? []) if (e.textContent !== words) e.textContent = words;
  });

  // canEdit is asked when rows are drawn: when its answers change (a role, say), the rows are drawn again
  let answered = null;
  $effect(() => {
    if (!canEdit) return;
    ticks;
    const view = core.view();
    const answers = view.rows.map((r) => view.headers.map((h) => (h.editable ? (canEdit(r.row, h.id) ? '1' : '0') : '')).join('')).join();
    untrack(() => {
      if (answered !== null && answers !== answered) mounted?.redraw();
      answered = answers;
    });
  });

  onDestroy(() => {
    if (!given) made?.destroy();
  });

  /** The core table. */
  export function getTable() {
    return core;
  }
  /** 'table' or 'cards', as on screen now. */
  export function getLayout() {
    return mounted?.layout();
  }
  /** Draws the rows again. */
  export function redraw() {
    mounted?.redraw();
  }
</script>

<div bind:this={box} {...attributes}></div>
<div style:display="none">
  {#each portals as portal (portal.key)}
    <span style:display="contents" {@attach into(portal.element)}>{@render snippetFor(portal.column)?.({ cell: portal.cell, row: portal.row })}</span>
  {/each}
</div>
