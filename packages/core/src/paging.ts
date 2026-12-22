// SPDX-License-Identifier: MIT
// Page numbers: how many pages, which rows a page shows, and the window of page numbers for a pager.

/** The number of pages: at least 1, so an empty result still has page 1. */
export function pageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage));
}

/** The first page, the last page and two on each side of the current one; a gap of one page shows that page, a bigger gap shows …. */
export function pageWindow(current: number, pages: number): (number | '…')[] {
  const shown: number[] = [1];
  for (let n = Math.max(2, current - 2); n <= Math.min(pages, current + 2); n++) shown.push(n);
  if (shown[shown.length - 1] !== pages) shown.push(pages);
  const out: (number | '…')[] = [];
  for (let i = 0; i < shown.length; i++) {
    if (i > 0) {
      const gap = shown[i] - shown[i - 1];
      if (gap === 2) out.push(shown[i] - 1);
      else if (gap > 2) out.push('…');
    }
    out.push(shown[i]);
  }
  return out;
}
