// SPDX-License-Identifier: MIT
// Options in React are new objects on every render. These helpers tell a real change from a new object with the same content, and
// let a function given once always run the version of the newest render, so nothing is built again without a reason.

import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** useLayoutEffect in the browser; on a server, where React 18 would warn about it, an effect that never runs. */
export const useBrowserLayoutEffect: typeof useLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** The value of the newest render that reached the screen. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useBrowserLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

const texts = new WeakMap<object, string>();

/** The content of an option as text: two options with the same content have the same text, whatever their functions do. */
export function contentOf(value: unknown): string {
  const known = typeof value === 'object' && value !== null ? texts.get(value) : undefined;
  if (known !== undefined) return known;
  const text = JSON.stringify(value, (_key, v: unknown) => (typeof v === 'function' ? 'ƒ' : v)) ?? '';
  // A definition is one object used for as long as the page is open, and it is the large one.
  if (typeof value === 'object' && value !== null && Object.isFrozen(value)) texts.set(value, text);
  return text;
}

type Fn = (...args: unknown[]) => unknown;

/**
 * A copy of an option in which every function runs the function that stands in its place in the newest render. get() gives the
 * option as it is now.
 */
export function following<T>(value: T, get: () => T | undefined): T {
  if (typeof value === 'function') {
    return function (this: unknown, ...args: unknown[]): unknown {
      const now = get();
      return ((typeof now === 'function' ? now : value) as Fn).apply(this, args);
    } as T;
  }
  if (Array.isArray(value)) return value.map((v: unknown, i) => following(v, () => (get() as unknown[] | undefined)?.[i])) as T;
  if (typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) out[key] = following((value as Record<string, unknown>)[key], () => (get() as Record<string, unknown> | undefined)?.[key]);
    return out as T;
  }
  return value;
}
