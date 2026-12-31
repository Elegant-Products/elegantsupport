/** Text made safe to put inside HTML, for the few pages and emails the Worker writes itself. */
export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** A link that looks like a button, for emails. */
export function htmlButton(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border:1px solid #d4d4d8;border-radius:8px;color:#18181b;text-decoration:none;font-weight:600">${escapeHtml(label)}</a>`;
}
