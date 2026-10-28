import { createInstance, type i18n as I18n } from "i18next";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import type { WidgetConfig } from "../../../shared/types";
import { createWidgetApi, failureText } from "../widget-api";
import { EmbeddedWidget } from "./embedded-widget";
import { shadowRootStyles } from "./shadow-styles";
import styles from "./widget.css?inline";

/**
 * widget.js, the website widget customers paste onto their own sites:
 *
 *   <script src="https://<helpdesk>/widget.js" data-workspace="<embed key>" async></script>
 *
 * It talks to the helpdesk it was loaded from. It reads its config with the embed
 * key, then draws itself in a shadow root at the end of <body>. When the widget
 * can't show (turned off, a site that isn't allowed, a wrong key), it says why in
 * the console and draws nothing.
 */

const HOST_TAG = "elegantsupport-widget";

/** The script tag that loaded this file. Read straight away: it's only known while the script first runs. */
function ownScript(): HTMLScriptElement | null {
  const current = document.currentScript;
  if (current instanceof HTMLScriptElement) {
    return current;
  }
  return document.querySelector<HTMLScriptElement>("script[data-workspace]");
}

function warn(message: string) {
  console.warn(`Elegant Support widget: ${message}`);
}

/** An async script can run before <body> exists. */
function bodyReady(): Promise<void> {
  if (document.readyState !== "loading") {
    return Promise.resolve();
  }
  return new Promise((resolve) => document.addEventListener("DOMContentLoaded", () => resolve(), { once: true }));
}

/** The widget's strings, in the workspace's language, from its config. */
function stringsFor(config: WidgetConfig): I18n {
  const i18n = createInstance();
  void i18n.init({
    resources: { [config.language]: { widget: config.strings } },
    lng: config.language,
    defaultNS: "widget",
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return i18n;
}

/** The shadow root the widget draws in, with its own stylesheet. */
function createShadowMount(): HTMLElement {
  const host = document.createElement(HOST_TAG);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = shadowRootStyles(styles);
  const mount = document.createElement("div");
  shadow.append(style, mount);
  document.body.append(host);
  return mount;
}

async function start(script: HTMLScriptElement | null) {
  const embedKey = script?.dataset.workspace;
  if (!script || !embedKey) {
    warn('add data-workspace="<embed key>" to the script tag. Settings → Website widget has the snippet.');
    return;
  }
  if (document.querySelector(HOST_TAG)) {
    return;
  }
  const api = createWidgetApi(`${new URL(script.src).origin}/api`);
  let config: WidgetConfig;
  try {
    config = await api.config(embedKey);
  } catch (failure) {
    warn(failureText(failure, "the help desk couldn't be reached."));
    return;
  }
  await bodyReady();
  createRoot(createShadowMount()).render(
    <I18nextProvider i18n={stringsFor(config)}>
      <EmbeddedWidget api={api} embedKey={embedKey} initialConfig={config} />
    </I18nextProvider>,
  );
}

void start(ownScript());
