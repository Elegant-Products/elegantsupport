import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";
import "./i18n";
import "./core";
import { App } from "./app";
import { startTheme } from "./theme/theme";

/**
 * Starts the dashboard. Importing this file loads the styles and strings and
 * registers the open app's own screens (core.tsx). An extension's entry file
 * imports it, then its own registrations, then calls startApp().
 */
export function startApp(): void {
  // Paint the saved colours before the first render, so there is no flash.
  startTheme();

  const root = document.getElementById("root");
  if (!root) {
    throw new Error("Missing #root element");
  }

  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
