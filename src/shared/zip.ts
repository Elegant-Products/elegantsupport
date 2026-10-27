/**
 * Just enough of the ZIP format (PKWARE's APPNOTE) to write an archive of text files one
 * at a time: each file is compressed whole with deflate into its own entry (zipEntry), and
 * once every entry is written, zipDirectory makes the central directory that ends the
 * archive. The entries and the directory, one after the other, are the archive. So an
 * archive can be built across many runs, each keeping only its own entries' bytes.
 *
 * No ZIP64: an archive stays under MAX_ZIP_BYTES and MAX_ZIP_ENTRIES. File names are
 * UTF-8 (flag bit 11), and every entry carries the same modification time.
 */

/** What the central directory needs to know about one entry. */
export interface ZipEntryRecord {
  name: string;
  crc32: number;
  compressedSize: number;
  size: number;
}

export interface ZipEntry {
  /** The local file header followed by the compressed bytes. */
  bytes: Uint8Array<ArrayBuffer>;
  record: ZipEntryRecord;
}

/** Without ZIP64, offsets and sizes are 32-bit. */
export const MAX_ZIP_BYTES = 0xffffffff;
/** Without ZIP64, the entry count is 16-bit. */
export const MAX_ZIP_ENTRIES = 0xffff;

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_OF_DIRECTORY_SIGNATURE = 0x06054b50;
const LOCAL_HEADER_LENGTH = 30;
const CENTRAL_HEADER_LENGTH = 46;
const END_OF_DIRECTORY_LENGTH = 22;
/** 2.0: the version that brought deflate. */
const VERSION = 20;
/** Bit 11: the file name is UTF-8. */
const UTF8_NAMES = 0x0800;
const DEFLATE = 8;

// ---------- CRC-32 ----------

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      if (value & 1) {
        value = 0xedb88320 ^ (value >>> 1);
      } else {
        value = value >>> 1;
      }
    }
    table[index] = value;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

/** The CRC-32 a ZIP entry carries, of the bytes before compression. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ---------- Dates ----------

/** MS-DOS time: two-second steps since midnight, in UTC. */
function dosTime(date: Date): number {
  return (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2);
}

/** MS-DOS date: years since 1980, month and day, in UTC. */
function dosDate(date: Date): number {
  return ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
}

// ---------- Entries ----------

async function deflate(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const compressed = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

/** The local file header and the compressed bytes after it. */
export function zipEntryLength(record: ZipEntryRecord): number {
  return LOCAL_HEADER_LENGTH + new TextEncoder().encode(record.name).byteLength + record.compressedSize;
}

/** One text file, as UTF-8, compressed, with the local header that goes before it. */
export async function zipEntry(name: string, text: string, modifiedAt: Date): Promise<ZipEntry> {
  const nameBytes = new TextEncoder().encode(name);
  const content = new TextEncoder().encode(text);
  const compressed = await deflate(text);
  const record: ZipEntryRecord = { name, crc32: crc32(content), compressedSize: compressed.byteLength, size: content.byteLength };

  const bytes = new Uint8Array(LOCAL_HEADER_LENGTH + nameBytes.byteLength + compressed.byteLength);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, LOCAL_HEADER_SIGNATURE, true);
  header.setUint16(4, VERSION, true);
  header.setUint16(6, UTF8_NAMES, true);
  header.setUint16(8, DEFLATE, true);
  header.setUint16(10, dosTime(modifiedAt), true);
  header.setUint16(12, dosDate(modifiedAt), true);
  header.setUint32(14, record.crc32, true);
  header.setUint32(18, record.compressedSize, true);
  header.setUint32(22, record.size, true);
  header.setUint16(26, nameBytes.byteLength, true);
  header.setUint16(28, 0, true);
  bytes.set(nameBytes, LOCAL_HEADER_LENGTH);
  bytes.set(compressed, LOCAL_HEADER_LENGTH + nameBytes.byteLength);
  return { bytes, record };
}

// ---------- The central directory ----------

function centralHeader(record: ZipEntryRecord, offset: number, modifiedAt: Date): Uint8Array<ArrayBuffer> {
  const nameBytes = new TextEncoder().encode(record.name);
  const bytes = new Uint8Array(CENTRAL_HEADER_LENGTH + nameBytes.byteLength);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, CENTRAL_HEADER_SIGNATURE, true);
  header.setUint16(4, VERSION, true);
  header.setUint16(6, VERSION, true);
  header.setUint16(8, UTF8_NAMES, true);
  header.setUint16(10, DEFLATE, true);
  header.setUint16(12, dosTime(modifiedAt), true);
  header.setUint16(14, dosDate(modifiedAt), true);
  header.setUint32(16, record.crc32, true);
  header.setUint32(20, record.compressedSize, true);
  header.setUint32(24, record.size, true);
  header.setUint16(28, nameBytes.byteLength, true);
  // Extra field, comment, disk number, internal and external attributes: all zero.
  header.setUint32(42, offset, true);
  bytes.set(nameBytes, CENTRAL_HEADER_LENGTH);
  return bytes;
}

function endOfDirectory(entryCount: number, directoryLength: number, directoryOffset: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(END_OF_DIRECTORY_LENGTH);
  const record = new DataView(bytes.buffer);
  record.setUint32(0, END_OF_DIRECTORY_SIGNATURE, true);
  record.setUint16(8, entryCount, true);
  record.setUint16(10, entryCount, true);
  record.setUint32(12, directoryLength, true);
  record.setUint32(16, directoryOffset, true);
  return bytes;
}

/**
 * The end of the archive, for entries written in this order straight one after the
 * other from the archive's first byte: each entry's header in the central directory,
 * then the end-of-directory record.
 */
export function zipDirectory(records: ZipEntryRecord[], modifiedAt: Date): Uint8Array<ArrayBuffer> {
  const headers: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let directoryLength = 0;
  for (const record of records) {
    const header = centralHeader(record, offset, modifiedAt);
    headers.push(header);
    directoryLength += header.byteLength;
    offset += zipEntryLength(record);
  }

  const bytes = new Uint8Array(directoryLength + END_OF_DIRECTORY_LENGTH);
  let position = 0;
  for (const header of headers) {
    bytes.set(header, position);
    position += header.byteLength;
  }
  bytes.set(endOfDirectory(records.length, directoryLength, offset), position);
  return bytes;
}
