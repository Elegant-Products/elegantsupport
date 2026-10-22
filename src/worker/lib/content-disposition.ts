/**
 * Content-Disposition for a file the customer named. The plain filename keeps only
 * safe ASCII; filename* carries the real name, UTF-8 and percent-encoded (RFC 6266),
 * so no name can break out of the header.
 */

function asciiFallback(fileName: string): string {
  const safe = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_").trim();
  if (safe === "") {
    return "file";
  }
  return safe;
}

/** RFC 5987: encodeURIComponent leaves ' ( ) * as they are, but they must be encoded too. */
function encodeExtended(fileName: string): string {
  return encodeURIComponent(fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Always "attachment": opened directly, a file downloads instead of rendering as a page. Thumbnails and previews aren't affected. */
export function attachmentDisposition(fileName: string): string {
  return `attachment; filename="${asciiFallback(fileName)}"; filename*=UTF-8''${encodeExtended(fileName)}`;
}
