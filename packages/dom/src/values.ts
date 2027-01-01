// SPDX-License-Identifier: MIT
// What the editor shows for a value and what it gives back to the core. Numbers are shown and read the way the table's locale
// writes their decimal sign, and a percent column is typed as a percent (12.5 for 0.125).

import { rawText } from '@plaidgrid/core';
import type { DefinedColumn } from '@plaidgrid/core';

export interface NumberMarks {
  decimal: string;
  group: string;
}

export function numberMarks(locale: string | undefined): NumberMarks {
  const marks = { decimal: '.', group: ',' };
  if (typeof Intl === 'undefined' || typeof Intl.NumberFormat !== 'function') return marks;
  const format = new Intl.NumberFormat(locale);
  if (typeof format.formatToParts !== 'function') return marks;
  for (const part of format.formatToParts(1234567.5)) {
    // a sign a keyboard does not have (such as the Arabic decimal point) is left as the plain point
    if (part.type === 'decimal' && part.value === ',') marks.decimal = ',';
    if (part.type === 'group') marks.group = part.value;
  }
  if (marks.group === marks.decimal) marks.group = marks.decimal === ',' ? '.' : ',';
  return marks;
}

const PLAIN = /^-?[0-9]+(\.[0-9]+)?$/;
const isNumber = (column: DefinedColumn): boolean => column.kind === 'int' || column.kind === 'decimal';

/** The text the editor starts with. */
export function inputText(column: DefinedColumn, value: unknown, marks: NumberMarks): string {
  let text = rawText(column, value);
  if (!isNumber(column) || !PLAIN.test(text)) return text;
  if (column.format === 'percent') text = shift(text, 2);
  return text.replace('.', marks.decimal);
}

/** What was typed, as the text the core checks; null when it is a number the locale does not write that way. */
export function typedText(column: DefinedColumn, typed: string, marks: NumberMarks): string | null {
  if (!isNumber(column)) return typed;
  let text = typed.replace(/[\s\u00a0\u202f]/g, '').replace(/\u2212/g, '-');
  if (marks.group === '\u2019') text = text.replace(/'/g, '\u2019'); // Swiss numbers, typed on a plain keyboard
  if (text === '') return '';
  const group = /\s/.test(marks.group) ? '\u0000' : literal(marks.group); // spaces are gone already
  const decimal = literal(marks.decimal);
  // groups are read only when they stand where a group can: "1,250" in English is 1250, "12,5" is not a number
  if (new RegExp('^-?[0-9]{1,3}(' + group + '[0-9]{2,3})*' + group + '[0-9]{3}(' + decimal + '[0-9]*)?$').test(text)) text = text.split(marks.group).join('');
  else if (!new RegExp('^-?[0-9]+(' + decimal + '[0-9]*)?$').test(text)) return null;
  text = text.replace(marks.decimal, '.').replace(/\.$/, '');
  return column.format === 'percent' ? shift(text, -2) : text;
}

/** An example of what to type, for the message about a wrong number. */
export function example(column: DefinedColumn, marks: NumberMarks): string {
  if (column.kind === 'int') return '1250';
  return column.kind === 'decimal' ? '12' + marks.decimal + '5' : '';
}

/** The text without the zeros at its end. Counted from the end: /0+$/ takes seconds on a text with very many zeros inside. */
function dropEndZeros(text: string): string {
  let end = text.length;
  while (end > 0 && text.charAt(end - 1) === '0') end--;
  return text.slice(0, end);
}

/** Moves the decimal point of a plain number: shift('0.125', 2) is '12.5', shift('5', -2) is '0.05'. No digit is lost. */
export function shift(text: string, places: number): string {
  const negative = text.charAt(0) === '-';
  const body = negative ? text.slice(1) : text;
  const dot = body.indexOf('.');
  let digits = dot < 0 ? body : body.slice(0, dot) + body.slice(dot + 1);
  let point = (dot < 0 ? body.length : dot) + places;
  if (point <= 0) {
    digits = '0'.repeat(1 - point) + digits;
    point = 1;
  }
  while (digits.length < point) digits += '0';
  const whole = digits.slice(0, point).replace(/^0+(?=[0-9])/, '');
  const fraction = dropEndZeros(digits.slice(point));
  const out = fraction ? whole + '.' + fraction : whole;
  return negative && out !== '0' ? '-' + out : out;
}

function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
