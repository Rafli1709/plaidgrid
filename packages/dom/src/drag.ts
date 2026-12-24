// SPDX-License-Identifier: MIT
// Moving a column by dragging its header with a mouse or a pen. The columns menu does the same with the keyboard and by touch,
// where a drag scrolls the table instead.

const FAR = 6; // pixels before a press becomes a drag, so a click stays a click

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
    swallowClick();
    if (drop && target) move(th.getAttribute('data-pg-col')!, target.getAttribute('data-pg-col')!, after);
  }

  /** The click that a browser sends after a drag must not sort the column it started on. */
  function swallowClick(): void {
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    headRow.addEventListener('click', stop, true);
    const later = win ? win.setTimeout.bind(win) : setTimeout;
    later(() => headRow.removeEventListener('click', stop, true), 0);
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
