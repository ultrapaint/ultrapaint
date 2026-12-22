/**
 * The entries of a zip file, read whole from its bytes: what the browser the server downloads
 * comes in (ADR 0008). Only what such a file holds is read: stored and deflated entries, no
 * encryption, no zip64. Unix modes are kept, so an executable stays one and a link stays a link.
 */
import { inflateRawSync } from "node:zlib";

/** One entry: a file with its bytes, a directory, or a symbolic link whose bytes are its target. */
export interface ZipEntry {
  /** Its bytes, inflated as they are asked for: this throws on a deflated entry that is broken. */
  readonly bytes: () => Uint8Array;
  readonly kind: "directory" | "file" | "link";
  /** Its Unix permissions, 0 where the zip was made where there are none. */
  readonly mode: number;
  /** Its path in the zip, with `/` between parts; never absolute, never through `..`. */
  readonly name: string;
}

const END_OF_DIRECTORY = 0x06_05_4b_50;
const DIRECTORY_ENTRY = 0x02_01_4b_50;
const LOCAL_ENTRY = 0x04_03_4b_50;
/** The end record is 22 bytes, after which a comment of up to 65535 bytes. */
const END_SEARCH = 22 + 0xff_ff;
const STORED = 0;
const DEFLATED = 8;
/** A Unix mode's file type is its bits above the permissions and the set-id bits. */
const TYPE_UNIT = 0o1_0000;
const LINK_TYPE = 0o12_0000;
const DIRECTORY_TYPE = 0o04_0000;
const PERMISSIONS = 0o1000;
const MADE_ON_UNIX = 3;
const DRIVE = /^[A-Za-z]:/;
const SEPARATOR = /[/\\]/;
const TRAILING_SLASHES = /\/+$/;

/** Whether `name` stays inside the folder it is written to. */
const staysInside = (name: string) =>
  name.length > 0 &&
  !name.startsWith("/") &&
  !DRIVE.test(name) &&
  !name.split(SEPARATOR).includes("..");

/** Where the end record is, or -1 in a file that is no zip. */
const endOf = (zip: Uint8Array, view: DataView) => {
  for (
    let at = zip.byteLength - 22;
    at >= Math.max(0, zip.byteLength - END_SEARCH);
    at -= 1
  ) {
    if (view.getUint32(at, true) === END_OF_DIRECTORY) {
      return at;
    }
  }
  return -1;
};

/** What an entry is, from the Unix mode its attributes keep (none where it was made elsewhere). */
const kindOf = (mode: number, name: string): ZipEntry["kind"] => {
  const type = Math.floor(mode / TYPE_UNIT) * TYPE_UNIT;
  if (type === LINK_TYPE) {
    return "link";
  }
  return type === DIRECTORY_TYPE || name.endsWith("/") ? "directory" : "file";
};

/** The entry the directory describes at `at`, with where the next begins, or what is wrong. */
const entryAt = (
  zip: Uint8Array,
  view: DataView,
  at: number
):
  | { readonly entry: ZipEntry; readonly next: number }
  | { readonly problem: string } => {
  if (
    at + 46 > zip.byteLength ||
    view.getUint32(at, true) !== DIRECTORY_ENTRY
  ) {
    return { problem: "its directory is cut short" };
  }
  const madeOn = view.getUint8(at + 5);
  const method = view.getUint16(at + 10, true);
  const packed = view.getUint32(at + 20, true);
  const nameLength = view.getUint16(at + 28, true);
  const attributes = view.getUint32(at + 38, true);
  const local = view.getUint32(at + 42, true);
  const name = new TextDecoder().decode(
    zip.subarray(at + 46, at + 46 + nameLength)
  );
  const next =
    at +
    46 +
    nameLength +
    view.getUint16(at + 30, true) +
    view.getUint16(at + 32, true);
  if (!staysInside(name)) {
    return { problem: `it holds ${JSON.stringify(name)}, outside its folder` };
  }
  if (method !== STORED && method !== DEFLATED) {
    return { problem: `${name} is packed in a way it cannot be read` };
  }
  if (
    local + 30 > zip.byteLength ||
    view.getUint32(local, true) !== LOCAL_ENTRY
  ) {
    return { problem: `${name} is not where its directory says` };
  }
  const start =
    local +
    30 +
    view.getUint16(local + 26, true) +
    view.getUint16(local + 28, true);
  if (start + packed > zip.byteLength) {
    return { problem: `${name} is cut short` };
  }
  const unix = madeOn === MADE_ON_UNIX ? Math.floor(attributes / 0x1_00_00) : 0;
  const data = zip.subarray(start, start + packed);
  return {
    entry: {
      bytes: () => (method === STORED ? data : inflateRawSync(data)),
      kind: kindOf(unix, name),
      mode: unix % PERMISSIONS,
      name: name.replace(TRAILING_SLASHES, ""),
    },
    next,
  };
};

/** The zip's entries, or what is wrong with it. */
export const readZip = (
  zip: Uint8Array
): { readonly entries: readonly ZipEntry[] } | { readonly problem: string } => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = endOf(zip, view);
  if (end < 0) {
    return { problem: "it is not a zip file" };
  }
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    const read = entryAt(zip, view, at);
    if ("problem" in read) {
      return read;
    }
    entries.push(read.entry);
    at = read.next;
  }
  return { entries };
};
