import i18n from "i18next";
import { initReactI18next } from "react-i18next";

/**
 * Every user-facing string lives in src/web/i18n/locales/<language>/<namespace>.json.
 * One namespace per area of the app (common, inbox, customers, people, kb, settings,
 * notifications, cloud, auth, gallery), so translators and screens never edit the same file.
 *
 * In components: const { t } = useTranslation("inbox"); t("composer.send").
 * Strings are always looked up inside components, never at module top level,
 * so they follow a language change.
 */

type LocaleModule = { default: Record<string, unknown> };

const localeFiles = import.meta.glob<LocaleModule>("./locales/*/*.json", { eager: true });

function buildResources(): Record<string, Record<string, Record<string, unknown>>> {
  const resources: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const [path, module] of Object.entries(localeFiles)) {
    const match = path.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/);
    if (!match) {
      continue;
    }
    const [, language, namespace] = match;
    resources[language] ??= {};
    resources[language][namespace] = module.default;
  }
  return resources;
}

void i18n.use(initReactI18next).init({
  resources: buildResources(),
  lng: "en",
  fallbackLng: "en",
  defaultNS: "common",
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
