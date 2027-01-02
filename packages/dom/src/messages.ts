// SPDX-License-Identifier: MIT
// Every text the web table shows. English and Indonesian ship with v1; a project can pass its own, whole or in part.

import type { EditCode, Kind, Op } from '@plaidgrid/core';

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
  /** The check box above a list of check boxes in the filter form. */
  selectAll: string;
  yes: string;
  no: string;
  columns: string;
  /** The handle of a column in the columns menu, with the column's place in the list. The numbers come already formatted. */
  move: (title: string, place: string, of: string) => string;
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
  /** The button on a cell that can be changed: from its column's title and the row's name. */
  edit: (column: string, row: string) => string;
  /** The button on a card, and the title of its sheet. */
  editRow: (row: string) => string;
  save: string;
  /** Said once a change is stored. */
  saved: string;
  /** The empty choice in a list, when a value may be left empty. */
  noValue: string;
  /** Why a value was not taken. `example` is a number written as the table's locale writes it. */
  editError: (code: EditCode, kind: Kind, example: string) => string;
  /** The pin button in the columns menu, pressed while the column is pinned. */
  pin: (title: string) => string;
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
  selectAll: 'Select all',
  yes: 'Yes',
  no: 'No',
  columns: 'Columns',
  move: (title, place, of) => 'Move ' + title + ' (' + place + ' of ' + of + ')',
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
  edit: (column, row) => 'Edit ' + column + ' of ' + row,
  editRow: (row) => 'Edit ' + row,
  save: 'Save',
  saved: 'Saved',
  noValue: '(none)',
  editError: (code, kind, example) => {
    if (code === 'required') return 'This cannot be empty.';
    if (code === 'too_long') return 'This is too long.';
    if (code === 'not_allowed') return 'Choose one of the listed values.';
    if (code === 'not_editable') return 'This cannot be changed.';
    if (code === 'not_found') return 'This row is no longer there.';
    if (code === 'save_failed') return 'The change could not be saved.';
    if (kind === 'int') return 'Enter a whole number, such as ' + example + '.';
    if (kind === 'decimal') return 'Enter a number, such as ' + example + '.';
    return kind === 'date' ? 'Enter a date.' : 'This value cannot be used.';
  },
  pin: (title) => 'Pin ' + title,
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
  selectAll: 'Pilih semua',
  yes: 'Ya',
  no: 'Tidak',
  columns: 'Kolom',
  move: (title, place, of) => 'Geser ' + title + ' (' + place + ' dari ' + of + ')',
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
  edit: (column, row) => 'Ubah ' + column + ' milik ' + row,
  editRow: (row) => 'Ubah ' + row,
  save: 'Simpan',
  saved: 'Tersimpan',
  noValue: '(kosong)',
  editError: (code, kind, example) => {
    if (code === 'required') return 'Tidak boleh kosong.';
    if (code === 'too_long') return 'Terlalu panjang.';
    if (code === 'not_allowed') return 'Pilih salah satu nilai yang tersedia.';
    if (code === 'not_editable') return 'Ini tidak dapat diubah.';
    if (code === 'not_found') return 'Baris ini sudah tidak ada.';
    if (code === 'save_failed') return 'Perubahan tidak dapat disimpan.';
    if (kind === 'int') return 'Isi bilangan bulat, misalnya ' + example + '.';
    if (kind === 'decimal') return 'Isi angka, misalnya ' + example + '.';
    return kind === 'date' ? 'Isi tanggal.' : 'Nilai ini tidak dapat dipakai.';
  },
  pin: (title) => 'Sematkan ' + title,
};

const OPS_ID: Record<Op, string> = { eq: '', in: '', gt: ' di atas', gte: ' dari', lt: ' di bawah', lte: ' sampai', contains: ' berisi', starts: ' diawali' };

/** 'en', 'id', or a project's own strings laid over English. */
export function pickMessages(given: 'en' | 'id' | Partial<Messages> | undefined): Messages {
  if (given === undefined || given === 'en') return en;
  if (given === 'id') return id;
  return { ...en, ...given };
}
