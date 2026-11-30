/**
 * A zip of files, stored as they are (ADR 0169): the screens a person exports are PNGs, which do
 * not compress further, so the writer needs no deflate and the editor no dependency for it. Names
 * are UTF-8; a zip of more than 4 GB, which needs ZIP64, is refused.
 */

/** A file of a zip: its name in the zip, `/` between folders, and its bytes. */
export interface ZipEntry {
  readonly bytes: Uint8Array;
  readonly name: string;
}

const LOCAL = 0x04_03_4b_50;
const CENTRAL = 0x02_01_4b_50;
const END = 0x06_05_4b_50;
/** 2.0: what reading a stored file needs. */
const VERSION = 20;
/** Bit 11: the names are UTF-8. */
const UTF8 = 0x08_00;
const MAX = 0xff_ff_ff_ff;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      // biome-ignore lint/suspicious/noBitwiseOperators: CRC-32 is defined on bits.
      c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
    }
    // biome-ignore lint/suspicious/noBitwiseOperators: as an unsigned 32-bit value.
    table[n] = c >>> 0;
  }
  return table;
})();

/** The CRC-32 a zip keeps of each file. */
const crc32 = (bytes: Uint8Array) => {
  let crc = 0xff_ff_ff_ff;
  for (const byte of bytes) {
    // biome-ignore lint/suspicious/noBitwiseOperators: CRC-32 is defined on bits.
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  // biome-ignore lint/suspicious/noBitwiseOperators: CRC-32 is defined on bits.
  return (crc ^ 0xff_ff_ff_ff) >>> 0;
};

/**
 * The date and time as MS-DOS writes them, in local time, from 1980: the year, month and day in
 * 7, 4 and 5 bits, the hours, minutes and seconds halved in 5, 6 and 5.
 */
const dosTime = (at: Date) => ({
  date:
    (Math.max(at.getFullYear(), 1980) - 1980) * 512 +
    (at.getMonth() + 1) * 32 +
    at.getDate(),
  time:
    at.getHours() * 2048 +
    at.getMinutes() * 32 +
    Math.floor(at.getSeconds() / 2),
});

/** A record of little-endian fields, each 2 or 4 bytes, then `tail`. */
const record = (
  fields: readonly (readonly [number, 2 | 4])[],
  tail: Uint8Array = new Uint8Array(0)
) => {
  const size = fields.reduce((sum, [, n]) => sum + n, 0);
  const out = new Uint8Array(size + tail.length);
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [value, n] of fields) {
    if (n === 2) {
      view.setUint16(at, value, true);
    } else {
      view.setUint32(at, value, true);
    }
    at += n;
  }
  out.set(tail, size);
  return out;
};

/** The files as one zip, each stored, dated now. */
export const zipOf = (entries: readonly ZipEntry[]): Blob => {
  const { date, time } = dosTime(new Date());
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const { bytes, name } of entries) {
    const encoded = encoder.encode(name);
    const crc = crc32(bytes);
    const common = [
      [VERSION, 2],
      [UTF8, 2],
      [0, 2],
      [time, 2],
      [date, 2],
      [crc, 4],
      [bytes.length, 4],
      [bytes.length, 4],
      [encoded.length, 2],
      [0, 2],
    ] as const;
    const local = record([[LOCAL, 4], ...common], encoded);
    if (offset + local.length + bytes.length > MAX) {
      throw new Error(
        "the screens come to more than 4 GB, too much for one zip"
      );
    }
    central.push(
      record(
        [
          [CENTRAL, 4],
          [VERSION, 2],
          ...common,
          [0, 2],
          [0, 2],
          [0, 2],
          [0, 4],
          [offset, 4],
        ],
        encoded
      )
    );
    parts.push(local, bytes);
    offset += local.length + bytes.length;
  }
  const size = central.reduce((sum, c) => sum + c.length, 0);
  const end = record([
    [END, 4],
    [0, 2],
    [0, 2],
    [entries.length, 2],
    [entries.length, 2],
    [size, 4],
    [offset, 4],
    [0, 2],
  ]);
  return new Blob([...parts, ...central, end] as BlobPart[], {
    type: "application/zip",
  });
};
