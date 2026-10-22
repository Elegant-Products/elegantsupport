/**
 * Images uploaded for articles, replies, logos and photos. The dashboard's
 * mock and the Worker refuse the same files. SVG is refused: it can carry a
 * script, which would run wherever the image is shown.
 */
export const UPLOADABLE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export function isUploadableImageType(contentType: string): boolean {
  return UPLOADABLE_IMAGE_TYPES.includes(contentType.toLowerCase());
}
