import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { widgetDevServer } from "./scripts/widget-dev-server";

// The Cloudflare plugin runs the Worker (src/worker, wrangler.jsonc) inside the dev
// server, so `npm run dev` serves the dashboard and the API from one address. The
// website widget's own bundle (widget.js) has its own config, vite.widget.config.ts;
// widgetDevServer serves it, and its test page, under the dev server.
export default defineConfig({
  plugins: [widgetDevServer(), react(), tailwindcss(), cloudflare()],
  server: { port: 5182, strictPort: true },
});
