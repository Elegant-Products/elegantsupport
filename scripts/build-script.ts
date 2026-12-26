import { build, type InlineConfig } from "vite";

/** Runs a Vite build that makes one script, and returns the script instead of writing it. */
export async function buildScript(config: InlineConfig): Promise<string> {
  const result = await build({ ...config, logLevel: "error", build: { ...config.build, write: false } });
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
  throw new Error("The build produced no script.");
}
