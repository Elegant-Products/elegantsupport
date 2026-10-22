/** Website widget limits and rules the settings screen and the Worker share. */

export const WIDGET_LAUNCHER_LABEL_MAX_LENGTH = 24;
export const WIDGET_WELCOME_MAX_LENGTH = 120;

/** A website's address, like lumenplugins.com or docs.lumenplugins.com: two or more labels of letters, digits and hyphens. */
const WEBSITE_HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** Whether a site can go on the widget's allowed list. Expects it lower-case, without https:// or a path. */
export function isWebsiteHostname(value: string): boolean {
  return WEBSITE_HOSTNAME_PATTERN.test(value);
}
