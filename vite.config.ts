import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// The Cloudflare plugin runs the Worker (src/worker, wrangler.jsonc) inside the dev
// server, so `npm run dev` serves the dashboard and the API from one address.
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  server: { port: 5182, strictPort: true },
});
