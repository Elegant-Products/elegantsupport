/** Slugs the Worker and the mock share, so an address is made the same way in both. */

/** "Send through SMTP!" → "send-through-smtp". Text with no letters or digits becomes the fallback. */
export function slugFrom(text: string, fallback: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug === "") {
    return fallback;
  }
  return slug;
}

/** The slug itself when no one has it yet, otherwise slug-2, then slug-3, and so on. */
export function firstFreeSlug(slug: string, taken: Set<string>): string {
  let candidate = slug;
  let number = 2;
  while (taken.has(candidate)) {
    candidate = `${slug}-${number}`;
    number += 1;
  }
  return candidate;
}

/** An article's address on the help centre: its title as a slug, unique among the workspace's other articles. */
export function articleSlug(title: string, otherArticleSlugs: Set<string>): string {
  return firstFreeSlug(slugFrom(title, "article"), otherArticleSlugs);
}

/** A category's address on the help centre (/collections/<slug>): its name as a slug, unique among the workspace's categories. */
export function categorySlug(name: string, otherCategorySlugs: Set<string>): string {
  return firstFreeSlug(slugFrom(name, "collection"), otherCategorySlugs);
}
