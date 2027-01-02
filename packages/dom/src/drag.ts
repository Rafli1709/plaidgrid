// SPDX-License-Identifier: MIT
// Moving a column by dragging: its header with a mouse or a pen (by touch a drag scrolls the table instead), or its handle in
// the columns menu with anything.

const FAR = 6; // pixels before a press becomes a drag, so a click stays a click

/** The click that a browser sends after a drag must not press what it started on. */
function swallowClick(box: HTMLElement): void {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  box.addEventListener('click', stop, true);
  setTimeout(() => box.removeEventListener('click', stop, true), 0);
}

interface Held {
  th: HTMLElement;
  x: number;
  y: number;
  moving: boolean;
  target: HTMLElement | null;
  after: boolean;
}

/** `move` puts the column just before or after another one of the same pin group. Returns what stops the listening. */
export function dragHeaders(headRow: HTMLElement, root: HTMLElement, move: (id: string, target: string, after: boolean) => void): () => void {
  const doc = headRow.ownerDocument;
  const win = doc.defaultView;
  let held: Held | null = null;

  const headers = () => Array.from(headRow.children).filter((c) => c.hasAttribute('data-pg-col')) as HTMLElement[];
  const group = (th: HTMLElement) => (th.classList.contains('pg-pin-start') ? 'start' : th.classList.contains('pg-pin-end') ? 'end' : '');

  function mark(target: HTMLElement | null, after: boolean): void {
    for (const th of headers()) th.classList.remove('pg-drop-before', 'pg-drop-after');
    if (target) target.classList.add(after ? 'pg-drop-after' : 'pg-drop-before');
  }

  function over(x: number): void {
    const source = held!.th;
    const rtl = !!win && win.getComputedStyle(headRow).direction === 'rtl';
    let target: HTMLElement | null = null;
    let after = false;
    for (const th of headers()) {
      const box = th.getBoundingClientRect();
      if (x < box.left || x >= box.right || group(th) !== group(source)) continue;
      target = th;
      after = x >= box.left + box.width / 2 !== rtl;
    }
    // dropping a column on itself, or right where it already is, moves nothing
    const list = headers();
    const from = list.indexOf(source);
    const to = target ? list.indexOf(target) : -1;
    if (to === from || (to === from - 1 && after) || (to === from + 1 && !after)) target = null;
    held!.target = target;
    held!.after = after;
    mark(target, after);
  }

  function finish(drop: boolean): void {
    if (!held) return;
    const { th, moving, target, after } = held;
    held = null;
    doc.removeEventListener('pointermove', onMove as EventListener);
    doc.removeEventListener('pointerup', onUp as EventListener);
    doc.removeEventListener('pointercancel', onCancel);
    doc.removeEventListener('keydown', onKey as EventListener, true);
    if (!moving) return;
    mark(null, false);
    root.classList.remove('pg-dragging');
    th.classList.remove('pg-dragged');
    swallowClick(headRow);
    if (drop && target) move(th.getAttribute('data-pg-col')!, target.getAttribute('data-pg-col')!, after);
  }

  function onMove(e: PointerEvent): void {
    if (!held) return;
    if (e.buttons === 0) return finish(false); // released somewhere that sent no pointerup
    if (!held.moving) {
      if (Math.abs(e.clientX - held.x) < FAR && Math.abs(e.clientY - held.y) < FAR) return;
      held.moving = true;
      root.classList.add('pg-dragging');
      held.th.classList.add('pg-dragged');
    }
    e.preventDefault();
    over(e.clientX);
  }
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && held?.moving) {
      e.preventDefault();
      finish(false);
    }
  }

  function onDown(e: PointerEvent): void {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const th = (e.target as Element).closest?.('th[data-pg-col]') as HTMLElement | null;
    if (!th || !headRow.contains(th)) return;
    finish(false);
    held = { th, x: e.clientX, y: e.clientY, moving: false, target: null, after: false };
    doc.addEventListener('pointermove', onMove as EventListener);
    doc.addEventListener('pointerup', onUp as EventListener);
    doc.addEventListener('pointercancel', onCancel);
    doc.addEventListener('keydown', onKey as EventListener, true);
  }

  headRow.addEventListener('pointerdown', onDown as EventListener);
  return () => {
    finish(false);
    headRow.removeEventListener('pointerdown', onDown as EventListener);
  };
}

interface Lifted {
  rows: HTMLElement[];
  /** Where the rows rest: the top and the height of each. */
  rests: [number, number][];
  from: number;
  to: number;
  /** The first and the last place it may take: those of its group, pinned at the start, not pinned, or pinned at the end. */
  group: [number, number];
  /** Where the press began, and the pointer now. */
  start: number;
  y: number;
  scrolled: number;
  moving: boolean;
}

/** The rows of the columns menu, dragged by their handles: the row follows the pointer and the others make way. `move` puts a
 *  column in the place of another one. Returns what stops the listening. */
export function dragRows(list: HTMLElement, root: HTMLElement, move: (id: string, other: string) => void): () => void {
  const doc = list.ownerDocument;
  let held: Lifted | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  function place(): void {
    const { rows, rests, from, group, start, y, scrolled } = held!;
    const [first, last] = group;
    const [top, height] = rests[from];
    const by = Math.max(rests[first][0] - top, Math.min(rests[last][0] + rests[last][1] - top - height, y - start + list.scrollTop - scrolled));
    // it takes a place once it covers half of the row there
    let to = from;
    while (to > first && top + by < rests[to - 1][0] + rests[to - 1][1] / 2) to--;
    while (to < last && top + by + height > rests[to + 1][0] + rests[to + 1][1] / 2) to++;
    held!.to = to;
    rows.forEach((row, i) => {
      const way = i === from ? by : i >= to && i < from ? height : i > from && i <= to ? -height : 0;
      row.style.transform = way ? 'translateY(' + way + 'px)' : '';
    });
  }

  function finish(drop: boolean): void {
    if (!held) return;
    const { rows, from, to, moving } = held;
    held = null;
    clearInterval(timer);
    doc.removeEventListener('pointermove', onMove as EventListener);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onCancel);
    doc.removeEventListener('keydown', onKey as EventListener, true);
    if (!moving) return;
    root.classList.remove('pg-dragging');
    list.classList.remove('pg-moving');
    rows[from].classList.remove('pg-lifted');
    for (const row of rows) row.style.transform = '';
    swallowClick(list);
    if (drop && to !== from) move(rows[from].getAttribute('data-pg-col')!, rows[to].getAttribute('data-pg-col')!);
  }

  function onMove(e: PointerEvent): void {
    if (!held) return;
    if (e.buttons === 0) return finish(false);
    held.y = e.clientY;
    if (!held.moving) {
      if (Math.abs(held.y - held.start) < FAR) return;
      held.moving = true;
      root.classList.add('pg-dragging');
      list.classList.add('pg-moving');
      held.rows[held.from].classList.add('pg-lifted');
      // near the top or the bottom of a list longer than its box, the list comes along
      timer = setInterval(() => {
        const box = list.getBoundingClientRect();
        const before = list.scrollTop;
        if (held!.y < box.top + 30) list.scrollTop -= 8;
        else if (held!.y > box.bottom - 30) list.scrollTop += 8;
        if (list.scrollTop !== before) place();
      }, 16);
    }
    e.preventDefault();
    place();
  }
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && held?.moving) {
      e.preventDefault(); // only the drag ends, the menu stays open
      finish(false);
    }
  }

  function onDown(e: PointerEvent): void {
    const row = e.button === 0 ? ((e.target as Element).closest('.pg-grip')?.closest('li') as HTMLElement | null | undefined) : null;
    if (!row) return;
    finish(false);
    const rows = Array.from(list.children) as HTMLElement[];
    const from = rows.indexOf(row);
    const side = (i: number) => rows[i]?.getAttribute('data-pg-side');
    const group: [number, number] = [from, from];
    while (side(group[0] - 1) === side(from)) group[0]--;
    while (side(group[1] + 1) === side(from)) group[1]++;
    held = { rows, rests: rows.map((r) => [r.offsetTop, r.offsetHeight]), from, to: from, group, start: e.clientY, y: e.clientY, scrolled: list.scrollTop, moving: false };
    doc.addEventListener('pointermove', onMove as EventListener);
    doc.addEventListener('pointerup', onUp);
    doc.addEventListener('pointercancel', onCancel);
    doc.addEventListener('keydown', onKey as EventListener, true);
  }

  list.addEventListener('pointerdown', onDown as EventListener);
  return () => {
    finish(false);
    list.removeEventListener('pointerdown', onDown as EventListener);
  };
}
