import { crc32 } from "../../src/shared/zip";

/**
 * Reads a ZIP the way an unzip tool does: from the end-of-directory record to the
 * central directory, then each entry's local header and its deflated bytes, checking
 * every CRC-32. Only what shared/zip.ts writes (deflate, no ZIP64).
 */

const END_OF_DIRECTORY_SIGNATURE = 0x06054b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Every file in the archive by its name, as text, in the order of the central directory. */
export async function readZip(archive: Uint8Array): Promise<Map<string, string>> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const endOffset = archive.byteLength - 22;
  if (view.getUint32(endOffset, true) !== END_OF_DIRECTORY_SIGNATURE) {
    throw new Error("No end-of-directory record where it should be.");
  }
  const entryCount = view.getUint16(endOffset + 10, true);
  let position = view.getUint32(endOffset + 16, true);

  const files = new Map<string, string>();
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (view.getUint32(position, true) !== CENTRAL_HEADER_SIGNATURE) {
      throw new Error(`Central header ${entry} is missing.`);
    }
    const expectedCrc = view.getUint32(position + 16, true);
    const compressedSize = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const localOffset = view.getUint32(position + 42, true);
    const name = new TextDecoder().decode(archive.subarray(position + 46, position + 46 + nameLength));
    position += 46 + nameLength;

    if (view.getUint32(localOffset, true) !== LOCAL_HEADER_SIGNATURE) {
      throw new Error(`The local header of ${name} is missing.`);
    }
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true);
    const content = await inflate(archive.subarray(dataStart, dataStart + compressedSize));
    if (crc32(content) !== expectedCrc) {
      throw new Error(`${name} doesn't match its CRC-32.`);
    }
    files.set(name, new TextDecoder().decode(content));
  }
  return files;
}
