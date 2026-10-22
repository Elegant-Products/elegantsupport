import { createInstance, type TFunction } from "i18next";
import common from "../../web/i18n/locales/en/common.json";
import helpCentreSite from "../../web/i18n/locales/en/helpCentreSite.json";
import widget from "../../web/i18n/locales/en/widget.json";

/**
 * The help centre's strings on the server. They live with every other string
 * in src/web/i18n/locales (helpCentreSite, plus the widget's contact form and
 * a few common words), so translators work in one place.
 *
 * English is the only language so far; a workspace's default language picks
 * the translation once there are others, falling back to English.
 */

const resources = {
  en: { helpCentreSite, widget, common },
};

type Language = keyof typeof resources;

const translators = new Map<Language, TFunction>();

function languageFor(requested: string): Language {
  if (requested in resources) {
    return requested as Language;
  }
  return "en";
}

/** A t() for the help centre's pages in the workspace's language. Made once per language, on first use. */
export function helpCentreTranslator(requestedLanguage: string): TFunction {
  const language = languageFor(requestedLanguage);
  const existing = translators.get(language);
  if (existing) {
    return existing;
  }
  const instance = createInstance();
  void instance.init({
    resources,
    lng: language,
    fallbackLng: "en",
    defaultNS: "helpCentreSite",
    // Hono's JSX escapes every value it renders, so i18next mustn't escape them too.
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  translators.set(language, instance.t);
  return instance.t;
}
