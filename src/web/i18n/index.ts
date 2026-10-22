import i18n from "i18next";
import { initReactI18next } from "react-i18next";

/**
 * Every user-facing string lives in src/web/i18n/locales/<language>/<namespace>.json.
 * One namespace per area of the app (common, inbox, customers, people, kb, settings,
 * notifications, auth, gallery), so translators and screens never edit the same file.
 *
 * In components: const { t } = useTranslation("inbox"); t("composer.send").
 * Strings are always looked up inside components, never at module top level,
 * so they follow a language change.
 *
 * An extension keeps its strings in its own locales/<language>/<namespace>.json
 * files and adds them with addLocaleFiles.
 */

type LocaleModule = { default: Record<string, unknown> };

/** Locale files as import.meta.glob("./locales/*\/*.json", { eager: true }) returns them, keyed by path. */
export type LocaleFiles = Record<string, LocaleModule>;

/** Adds each file's strings as the namespace its name gives, in the language its folder gives. */
export function addLocaleFiles(files: LocaleFiles): void {
  for (const [path, module] of Object.entries(files)) {
    const match = path.match(/locales\/([^/]+)\/([^/]+)\.json$/);
    if (!match) {
      continue;
    }
    const [, language, namespace] = match;
    i18n.addResourceBundle(language, namespace, module.default);
  }
}

void i18n.use(initReactI18next).init({
  resources: {},
  lng: "en",
  fallbackLng: "en",
  defaultNS: "common",
  interpolation: { escapeValue: false },
  returnNull: false,
});

addLocaleFiles(import.meta.glob<LocaleModule>("./locales/*/*.json", { eager: true }));

export default i18n;
