import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";
import "./i18n";
import "./core";
// Cloud edition screens. This import moves to the private elegantsupport-cloud repo's entry file.
import "./cloud";
import { App } from "./app";
import { startTheme } from "./theme/theme";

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
