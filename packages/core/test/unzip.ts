// SPDX-License-Identifier: MIT
// Reads back what the Excel export wrote, for the tests and for scripts/xlsx-sheets.ts.

import { inflateRawSync } from 'node:zlib';

/** The files of a zip, unpacked, to look inside the Excel file without a library. */
export function unzip(bytes: Uint8Array): Record<string, string> {
  const buf = Buffer.from(bytes);
  const out: Record<string, string> = {};
  let at = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(at + 10);
  at = buf.readUInt32LE(at + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(from, from + size);
    out[name] = (method === 8 ? inflateRawSync(body) : body).toString('utf8');
    at += 46 + nameLength;
  }
  return out;
}
