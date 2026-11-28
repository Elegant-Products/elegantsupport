import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { installAddress } from "../src/worker/db/schema";
import { appOrigin, loadSavedAppOrigin } from "../src/worker/lib/app-url";
import { db } from "./support/world";

/**
 * The install's address while APP_URL is empty: a self-hosted install deployed as it comes,
 * like from the Deploy to Cloudflare button. This file has its own database, so it starts
 * with no workspace and no saved address.
 */

const NO_APP_URL: Env = { ...env, APP_URL: "" };
const SET_UP_ON = "https://support.selfhosted.example";
const OWNER = { workspaceName: "Lumen Plugins", name: "Sara Malik", email: "sara@lumen.example", password: "lumen-owner-2026", timezone: "Europe/London" };

function installOn(origin: string): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/install`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(OWNER),
    }),
  );
}

describe("the install's address without APP_URL", () => {
  it("is the address first-run setup was opened on, and a later request on another host doesn't change it", async () => {
    await loadSavedAppOrigin(NO_APP_URL, db);
    expect(() => appOrigin(NO_APP_URL)).toThrow("This install has no address yet");

    expect((await installOn(SET_UP_ON)).status).toBe(200);
    expect((await installOn("https://help.customer-domain.example")).status).toBe(409);

    await loadSavedAppOrigin(NO_APP_URL, db);
    expect(appOrigin(NO_APP_URL)).toBe(SET_UP_ON);
    expect(await db.select({ origin: installAddress.origin }).from(installAddress).all()).toEqual([{ origin: SET_UP_ON }]);
  });

  it("gives way to APP_URL when that is set", () => {
    expect(appOrigin(env)).toBe(new URL(env.APP_URL).origin);
  });
});
