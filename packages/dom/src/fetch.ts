// SPDX-License-Identifier: MIT
// Server rows from a JSON address (response format v1): the table's query is added after a ?.

import type { RemoteSource, ServerResponse } from '@plaidgrid/core';

export function jsonLoad<Row>(win: Window | null, url: string): RemoteSource<Row>['load'] {
  const get: typeof fetch = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : fetch;
  return async (query, signal) => {
    const res = await get(url + (query === '' ? '' : (url.indexOf('?') >= 0 ? '&' : '?') + query), {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      signal,
    });
    if (!res.ok) throw new Error('The server answered ' + res.status);
    return (await res.json()) as ServerResponse<Row>;
  };
}
