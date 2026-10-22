import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";
import { widgetSettings } from "../src/web/api/mock/fixtures";

/**
 * The website widget under the dev server:
 * - /widget.js is the real bundle, built from vite.widget.config.ts on each request,
 *   so it always has your latest changes. `npm run build` writes it into dist/client.
 * - /dev/widget-embed is a plain page that loads it the way a customer's site would,
 *   with the seed's demo embed key, or ?key=<embed key>. Dev only: production has no such page.
 */

const EMBED_PAGE = new URL("./widget-embed-page.html", import.meta.url);
/** Found from this file, so a host's dev server (the cloud edition) builds the same widget. */
const WIDGET_CONFIG = fileURLToPath(new URL("../vite.widget.config.ts", import.meta.url));

async function buildWidget(): Promise<string> {
  const result = await build({ configFile: WIDGET_CONFIG, logLevel: "error", build: { write: false } });
  const outputs = Array.isArray(result) ? result : [result];
  for (const output of outputs) {
    if (!("output" in output)) {
      continue;
    }
    for (const file of output.output) {
      if (file.type === "chunk") {
        return file.code;
      }
    }
  }
  throw new Error("The widget build produced no script.");
}

/** The embed key from ?key=, or the demo workspace's (scripts/seed-local.ts loads it from the mock's fixtures). */
function embedKeyFrom(url: URL): string {
  return url.searchParams.get("key") ?? widgetSettings.embedKey;
}

async function embedPage(url: URL): Promise<string> {
  const template = await readFile(EMBED_PAGE, "utf8");
  const embedKey = embedKeyFrom(url).replace(/[^\w-]/g, "");
  return template.replaceAll("%EMBED_KEY%", embedKey);
}

export function widgetDevServer(): Plugin {
  return {
    name: "elegantsupport:widget-dev-server",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? "/", "http://dev.local");
        try {
          if (url.pathname === "/widget.js") {
            response.setHeader("Content-Type", "text/javascript; charset=utf-8");
            response.end(await buildWidget());
            return;
          }
          if (url.pathname === "/dev/widget-embed") {
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.end(await embedPage(url));
            return;
          }
        } catch (error) {
          next(error);
          return;
        }
        next();
      });
    },
  };
}
