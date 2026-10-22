/**
 * What an image file really is, read from its first bytes rather than the type the
 * sender claimed: PNG, JPEG, GIF or WebP, and its size in pixels. Uploads use it to
 * refuse files that only claim to be images, and every stored image gets its size,
 * so its thumbnail holds its space before it loads.
 */

export interface ImageFacts {
  contentType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
  width: number | null;
  height: number | null;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) {
    return false;
  }
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[offset + index] !== signature[index]) {
      return false;
    }
  }
  return true;
}

function bigEndian16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function bigEndian32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3];
}

function littleEndian16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function littleEndian24(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GIF = [0x47, 0x49, 0x46, 0x38];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function pngFacts(bytes: Uint8Array): ImageFacts {
  if (bytes.length < 24) {
    return { contentType: "image/png", width: null, height: null };
  }
  return { contentType: "image/png", width: bigEndian32(bytes, 16), height: bigEndian32(bytes, 20) };
}

function gifFacts(bytes: Uint8Array): ImageFacts {
  if (bytes.length < 10) {
    return { contentType: "image/gif", width: null, height: null };
  }
  return { contentType: "image/gif", width: littleEndian16(bytes, 6), height: littleEndian16(bytes, 8) };
}

/** JPEG keeps its size in the first "start of frame" segment, after any number of other segments. */
function jpegFacts(bytes: Uint8Array): ImageFacts {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      break;
    }
    const marker = bytes[offset + 1];
    const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isStartOfFrame) {
      return { contentType: "image/jpeg", width: bigEndian16(bytes, offset + 7), height: bigEndian16(bytes, offset + 5) };
    }
    offset += 2 + bigEndian16(bytes, offset + 2);
  }
  return { contentType: "image/jpeg", width: null, height: null };
}

/** WebP comes in three layouts: lossy (VP8), lossless (VP8L) and extended (VP8X). */
function webpFacts(bytes: Uint8Array): ImageFacts {
  const facts: ImageFacts = { contentType: "image/webp", width: null, height: null };
  if (bytes.length < 30) {
    return facts;
  }
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === "VP8 ") {
    facts.width = littleEndian16(bytes, 26) & 0x3fff;
    facts.height = littleEndian16(bytes, 28) & 0x3fff;
  }
  if (chunk === "VP8L") {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    facts.width = (bits & 0x3fff) + 1;
    facts.height = ((bits >> 14) & 0x3fff) + 1;
  }
  if (chunk === "VP8X") {
    facts.width = littleEndian24(bytes, 24) + 1;
    facts.height = littleEndian24(bytes, 27) + 1;
  }
  return facts;
}

/** The image's real type and size, or null when the bytes aren't a PNG, JPEG, GIF or WebP (an SVG included). */
export function readImageFacts(bytes: Uint8Array): ImageFacts | null {
  if (startsWith(bytes, PNG)) {
    return pngFacts(bytes);
  }
  if (startsWith(bytes, GIF)) {
    return gifFacts(bytes);
  }
  if (startsWith(bytes, JPEG)) {
    return jpegFacts(bytes);
  }
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) {
    return webpFacts(bytes);
  }
  return null;
}
