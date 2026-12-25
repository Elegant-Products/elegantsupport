/** Whether a link in text someone wrote goes to a web page or an email address, so not to a script (javascript:…). */
export function isWebOrEmailLink(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href);
}
