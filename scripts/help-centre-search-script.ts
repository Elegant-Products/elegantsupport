import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { buildScript } from "./build-script";

/**
 * Builds the help centre's live search (src/web/help-centre/search.ts) into one
 * classic script, /help-centre/search.js. The dev server builds it on each request;
 * a build puts it beside the dashboard's files. It is bundled, unlike the scripts in
 * public/help-centre, because it shares its search rules with the Worker.
 */

const SCRIPT_PATH = "help-centre/search.js";
/** Found from this file, so a host that has this repo as a submodule builds the same script. */
const ENTRY = fileURLToPath(new URL("../src/web/help-centre/search.ts", import.meta.url));

function buildSearchScript(): Promise<string> {
  return buildScript({
    configFile: false,
    publicDir: false,
    build: { lib: { entry: ENTRY, formats: ["iife"], name: "ElegantSupportHelpCentreSearch", fileName: "search" } },
  });
}

export function helpCentreSearchScript(): Plugin {
  return {
    name: "elegantsupport:help-centre-search-script",
    configureServer(server) {
      server.middlewares.use(`/${SCRIPT_PATH}`, async (_request, response, next) => {
        try {
          const script = await buildSearchScript();
          response.setHeader("Content-Type", "text/javascript; charset=utf-8");
          response.end(script);
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      // The Worker is built by the same config; only the browser's files get the script.
      if (this.environment.name === "client") {
        this.emitFile({ type: "asset", fileName: SCRIPT_PATH, source: await buildSearchScript() });
      }
    },
  };
}
