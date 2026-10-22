import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// widget.js, the website widget customers paste onto their sites: one classic script
// built from src/web/widget/embed/main.tsx. Preact stands in for React (preact/compat),
// so the widget is the dashboard's own widget components at a fraction of the size.
// `npm run build` writes it into dist/client beside the dashboard, and the Worker
// serves it as a static asset. Under the dev server, vite.config.ts builds it on request.
// The entry is found from this file, and dist/client from where the build runs, so a host
// that has this repo as a submodule (the cloud edition) builds widget.js into its own dist.
export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    alias: [
      { find: /^react$/, replacement: "preact/compat" },
      { find: /^react-dom$/, replacement: "preact/compat" },
      { find: /^react-dom\/client$/, replacement: "preact/compat/client" },
      { find: /^react\/jsx-runtime$/, replacement: "preact/compat/jsx-runtime" },
      { find: /^react\/jsx-dev-runtime$/, replacement: "preact/compat/jsx-dev-runtime" },
    ],
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: "dist/client",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: fileURLToPath(new URL("./src/web/widget/embed/main.tsx", import.meta.url)),
      formats: ["iife"],
      name: "ElegantSupportWidget",
      fileName: () => "widget.js",
    },
  },
});
