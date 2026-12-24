// SPDX-License-Identifier: MIT
// @plaidgrid/core/xlsx: the visible columns as an Excel file, with no library: a few XML parts in a zip, written here. Numbers,
// dates and yes/no stay real numbers, dates and booleans. Text is always text, so nothing in a cell can run as a formula.

import type { Table } from './table.ts';
import type { DefinedColumn } from './types.ts';
import { makeFormatter, rawText } from './format.ts';
import { isEmpty } from './rows.ts';
import { boolValue, dateText, numberText } from './values.ts';

/** The media type of the file, for a Blob or a response header. */
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface XlsxOptions {
  /** The rows on the screen, or every row that matches the search and filters. */
  rows: 'page' | 'matching';
  /** Cells as text, written as on screen. By default numbers, dates and yes/no are real Excel values. */
  formatted?: boolean;
  /** The sheet's name. Default "Data". */
  sheet?: string;
}

/** The table's visible columns as an .xlsx file. */
export async function exportXlsx<Row>(table: Table<Row>, options: XlsxOptions): Promise<Uint8Array<ArrayBuffer>> {
  const { columns, rows } = await table.exportData(options);
  const formats = columns.map((c) => makeFormatter(c, table.locale)); // the text as on screen, which also sizes the columns
  const widths = columns.map((c) => c.title.length);
  const cell = (column: number, row: number, value: unknown): string => {
    const at = 'r="' + letters(column) + row + '"';
    if (isEmpty(value)) return '';
    const col = columns[column];
    const shown = formats[column](value);
    const real = options.formatted ? null : typed(at, col, value);
    const written = real !== null || options.formatted ? shown : rawText(col, value);
    widths[column] = Math.max(widths[column], written.length);
    return real ?? text(at, written);
  };
  let data = '<row r="1">' + columns.map((c, i) => text('r="' + letters(i) + '1" s="1"', c.title)).join('') + '</row>';
  rows.forEach((values, n) => {
    data += '<row r="' + (n + 2) + '">' + values.map((value, i) => cell(i, n + 2, value)).join('') + '</row>';
  });

  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const name = (options.sheet ?? 'Data').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Data';
  const sheet =
    '<worksheet xmlns="' + main + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
    widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (Math.min(60, Math.max(8, w)) + 2) + '" customWidth="1"/>').join('') +
    '</cols><sheetData>' + data + '</sheetData><autoFilter ref="A1:' + letters(columns.length - 1) + (rows.length + 1) + '"/></worksheet>';
  const styles =
    '<styleSheet xmlns="' + main + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rp&quot; #,##0"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">' +
    // 0 general, 1 header, then the number formats: whole, two decimals, percent, rupiah, date
    [0, 0, 3, 4, 10, 164, 14].map((id, i) => '<xf numFmtId="' + id + '" fontId="' + (i === 1 ? 1 : 0) + '" fillId="0" borderId="0" xfId="0"' + (id ? ' applyNumberFormat="1"' : '') + (i === 1 ? ' applyFont="1"' : '') + '/>').join('') +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  return zip([
    [
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + type + 'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + type + 'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' + type + 'styles+xml"/></Types>',
    ],
    ['_rels/.rels', relationships([['officeDocument', 'xl/workbook.xml']], rel)],
    ['xl/workbook.xml', '<workbook xmlns="' + main + '" xmlns:r="' + rel + '"><sheets><sheet name="' + escape(name) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', relationships([['worksheet', 'worksheets/sheet1.xml'], ['styles', 'styles.xml']], rel)],
    ['xl/styles.xml', styles],
    ['xl/worksheets/sheet1.xml', sheet],
  ]);
}

/** A real Excel value for the column's kind, or null when the value is better kept as text. */
function typed(at: string, column: DefinedColumn, value: unknown): string | null {
  if (column.kind === 'int' || column.kind === 'decimal') {
    const n = numberText(value);
    // Excel holds 15 digits: a longer number stays text, so no digit changes.
    if (n === null || n.replace(/^-?0*\.?0*|\./g, '').length > 15) return null;
    const style = column.format === 'decimal2' ? 3 : column.format === 'percent' ? 4 : column.format === 'idr' ? 5 : column.format === 'number' && column.kind === 'int' ? 2 : 0;
    return '<c ' + at + ' s="' + style + '"><v>' + n + '</v></c>';
  }
  if (column.kind === 'date') {
    const d = dateText(value);
    // Excel counts days from the end of 1899, and is a day off before March 1900.
    if (d === null || d < '1900-03-01') return null;
    const day = (Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) - Date.UTC(1899, 11, 30)) / 86400000;
    return '<c ' + at + ' s="6"><v>' + day + '</v></c>';
  }
  if (column.kind === 'bool') {
    const b = boolValue(value);
    return b === null ? null : '<c ' + at + ' t="b"><v>' + (b ? 1 : 0) + '</v></c>';
  }
  return null;
}

function text(at: string, value: string): string {
  return '<c ' + at + ' t="inlineStr"><is><t xml:space="preserve">' + escape(value.slice(0, 32767)) + '</t></is></c>';
}

/** Text for XML: the signs escaped, and the characters XML cannot hold left out. */
function escape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
}

function letters(index: number): string {
  return (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));
}

function relationships(list: [string, string][], rel: string): string {
  return '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(([kind, target], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/' + kind + '" Target="' + target + '"/>').join('') + '</Relationships>';
}

// ---------------------------------------------------------------------------------------------------------------- the zip

const CRC = /* @__PURE__ */ Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Raw deflate where the platform has it (browsers, Node 21+), else null: the part is then stored as it is. */
async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const stream = new CompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    void writer.write(data);
    void writer.close();
    return new Uint8Array(await new Response(stream.readable).arrayBuffer());
  } catch {
    return null;
  }
}

/** A record of the zip format: each field as [value, bytes], little-endian, then the name. */
function record(fields: [number, 2 | 4][], name: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = fields.reduce((n, f) => n + f[1], 0);
  const out = new Uint8Array(size + name.length);
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [value, bytes] of fields) {
    if (bytes === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += bytes;
  }
  out.set(name, at);
  return out;
}

async function zip(files: [string, string][]): Promise<Uint8Array<ArrayBuffer>> {
  const utf8 = new TextEncoder();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  for (const [path, content] of files) {
    const data = new Uint8Array(utf8.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + content));
    const packed = await deflate(data);
    const body = packed ?? data;
    const name = utf8.encode(path);
    // version 20, names in UTF-8, deflated or stored, dated 1 January 1980
    const common: [number, 2 | 4][] = [[20, 2], [0x0800, 2], [packed ? 8 : 0, 2], [0, 2], [0x21, 2], [crc32(data), 4], [body.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const local = record([[0x04034b50, 4], ...common], name);
    index.push(record([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]], name));
    parts.push(local, body);
    offset += local.length + body.length;
  }
  const size = index.reduce((n, p) => n + p.length, 0);
  const end = record([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]], new Uint8Array(0));
  const all = [...parts, ...index, end];
  const out = new Uint8Array(offset + size + end.length);
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
