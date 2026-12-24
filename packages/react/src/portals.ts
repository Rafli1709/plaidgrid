// SPDX-License-Identifier: MIT
// React content inside markup that React did not make: the web package asks for something to put in an option or a day, gets an
// empty element, and React draws into it through a portal.

import { createElement, Fragment, useSyncExternalStore } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface Portals<Item> {
  /** An empty element that React fills with what draw makes of the item. */
  host(doc: Document, item: Item): HTMLElement;
  /** Tells React about new elements, and forgets those that left the page. */
  commit(): void;
  subscribe(listener: () => void): () => void;
  list(): readonly Portal<Item>[];
}

interface Portal<Item> {
  key: string;
  element: HTMLElement;
  item: Item;
}

export function createPortals<Item>(): Portals<Item> {
  const listeners = new Set<() => void>();
  let list: readonly Portal<Item>[] = [];
  let fresh: Portal<Item>[] = [];
  let made = 0;
  let waiting = false;
  function commit(): void {
    waiting = false;
    const next = [...list, ...fresh].filter((p) => p.element.isConnected);
    fresh = [];
    if (next.length === list.length && next.every((p, i) => p === list[i])) return;
    list = next;
    for (const l of [...listeners]) l();
  }
  return {
    host(doc, item) {
      const element = doc.createElement('span');
      element.style.display = 'contents';
      fresh.push({ key: String(++made), element, item });
      // Once the web package has put the element in place, and still before the browser paints.
      if (!waiting) {
        waiting = true;
        queueMicrotask(() => {
          if (waiting) commit();
        });
      }
      return element;
    },
    commit,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    list: () => list,
  };
}

/** Draws every element's content. useSyncExternalStore makes each change land before the browser paints. */
export function PortalLayer<Item>({ portals, draw }: { portals: Portals<Item>; draw: (item: Item) => ReactNode }): ReactElement {
  const list = useSyncExternalStore(portals.subscribe, portals.list, portals.list);
  return createElement(Fragment, null, ...list.map((p) => createPortal(draw(p.item), p.element, p.key)));
}
