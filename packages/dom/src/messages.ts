// SPDX-License-Identifier: MIT
// Every text the web table shows. English and Indonesian ship with v1; a project can pass its own, whole or in part.

import type { Op } from '@plaidgrid/core';

export interface Messages {
  search: string;
  sortedAsc: string;
  sortedDesc: string;
  /** Read after a sorted header, for the second and third sort column. */
  sortOrder: (n: number) => string;
  selectRow: (label: string) => string;
  selectPage: string;
  /** The status line, such as "21–40 of 133". The numbers come already formatted. */
  shown: (from: string, to: string, total: string) => string;
  selected: (count: string) => string;
  empty: string;
  loading: string;
  error: string;
  retry: string;
  /** A link shown with a failed load, to the same view as a page the server prints (see the fallbackLink option). */
  plainPage: string;
  pages: string;
  previous: string;
  next: string;
  page: (n: string) => string;
  perPage: string;
  selectAllMatching: (total: string) => string;
  allSelected: (total: string) => string;
  clearSelection: string;
  filters: string;
  filtersOn: (count: number) => string;
  apply: string;
  reset: string;
  any: string;
  yes: string;
  no: string;
  columns: string;
  moveUp: (title: string) => string;
  moveDown: (title: string) => string;
  /** The label of one filter field, from its column's title and operator. */
  filter: (title: string, op: Op) => string;
  /** The phone card view: the Sort button and sheet. */
  sort: string;
  sortBy: string;
  order: string;
  ascending: string;
  descending: string;
  defaultOrder: string;
  cancel: string;
  close: string;
  /** The button under the cards that adds the next page. */
  showMore: string;
  /** The status line under the cards, such as "40 of 133". The numbers come already formatted. */
  shownOf: (count: string, total: string) => string;
  /** The disclosure at the bottom of a card that holds its priority 3 fields. */
  more: string;
  selectShown: string;
}

export const en: Messages = {
  search: 'Search',
  sortedAsc: 'sorted ascending',
  sortedDesc: 'sorted descending',
  sortOrder: (n) => 'sort ' + n,
  selectRow: (label) => 'Select ' + label,
  selectPage: 'Select all rows on this page',
  shown: (from, to, total) => from + '–' + to + ' of ' + total,
  selected: (count) => count + ' selected',
  empty: 'No matching rows',
  loading: 'Loading…',
  error: 'The rows could not be loaded.',
  retry: 'Try again',
  plainPage: 'Open this view as a plain page',
  pages: 'Pages',
  previous: 'Previous page',
  next: 'Next page',
  page: (n) => 'Page ' + n,
  perPage: 'Rows per page',
  selectAllMatching: (total) => 'Select all ' + total + ' matching rows',
  allSelected: (total) => 'All ' + total + ' matching rows are selected.',
  clearSelection: 'Clear selection',
  filters: 'Filters',
  filtersOn: (count) => 'Filters (' + count + ')',
  apply: 'Apply',
  reset: 'Reset',
  any: 'Any',
  yes: 'Yes',
  no: 'No',
  columns: 'Columns',
  moveUp: (title) => 'Move ' + title + ' up',
  moveDown: (title) => 'Move ' + title + ' down',
  filter: (title, op) => title + OPS_EN[op],
  sort: 'Sort',
  sortBy: 'Sort by',
  order: 'Order',
  ascending: 'Ascending',
  descending: 'Descending',
  defaultOrder: 'Default order',
  cancel: 'Cancel',
  close: 'Close',
  showMore: 'Show more',
  shownOf: (count, total) => count + ' of ' + total,
  more: 'More',
  selectShown: 'Select all shown',
};

const OPS_EN: Record<Op, string> = { eq: '', in: '', gt: ' above', gte: ' from', lt: ' below', lte: ' to', contains: ' contains', starts: ' starts with' };

export const id: Messages = {
  search: 'Cari',
  sortedAsc: 'urut naik',
  sortedDesc: 'urut turun',
  sortOrder: (n) => 'urutan ke-' + n,
  selectRow: (label) => 'Pilih ' + label,
  selectPage: 'Pilih semua baris di halaman ini',
  shown: (from, to, total) => from + '–' + to + ' dari ' + total,
  selected: (count) => count + ' dipilih',
  empty: 'Tidak ada baris yang cocok',
  loading: 'Memuat…',
  error: 'Baris tidak dapat dimuat.',
  retry: 'Coba lagi',
  plainPage: 'Buka tampilan ini sebagai halaman biasa',
  pages: 'Halaman',
  previous: 'Halaman sebelumnya',
  next: 'Halaman berikutnya',
  page: (n) => 'Halaman ' + n,
  perPage: 'Baris per halaman',
  selectAllMatching: (total) => 'Pilih semua ' + total + ' baris yang cocok',
  allSelected: (total) => 'Semua ' + total + ' baris yang cocok sudah dipilih.',
  clearSelection: 'Hapus pilihan',
  filters: 'Filter',
  filtersOn: (count) => 'Filter (' + count + ')',
  apply: 'Terapkan',
  reset: 'Atur ulang',
  any: 'Semua',
  yes: 'Ya',
  no: 'Tidak',
  columns: 'Kolom',
  moveUp: (title) => 'Geser ' + title + ' ke atas',
  moveDown: (title) => 'Geser ' + title + ' ke bawah',
  filter: (title, op) => title + OPS_ID[op],
  sort: 'Urutkan',
  sortBy: 'Urut menurut',
  order: 'Arah',
  ascending: 'Naik',
  descending: 'Turun',
  defaultOrder: 'Urutan bawaan',
  cancel: 'Batal',
  close: 'Tutup',
  showMore: 'Tampilkan lagi',
  shownOf: (count, total) => count + ' dari ' + total,
  more: 'Selengkapnya',
  selectShown: 'Pilih semua yang tampil',
};

const OPS_ID: Record<Op, string> = { eq: '', in: '', gt: ' di atas', gte: ' dari', lt: ' di bawah', lte: ' sampai', contains: ' berisi', starts: ' diawali' };

/** 'en', 'id', or a project's own strings laid over English. */
export function pickMessages(given: 'en' | 'id' | Partial<Messages> | undefined): Messages {
  if (given === undefined || given === 'en') return en;
  if (given === 'id') return id;
  return { ...en, ...given };
}
