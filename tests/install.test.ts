import { describe, expect, it } from "vitest";
import type { Agent, InstallStatus, Role } from "../src/shared/types";
import { addWorkspace, callApi, jsonRequest, sessionCookieFrom, withCookie } from "./support/world";

/**
 * First-run setup. Each test file gets its own copy of the database, so this one
 * starts with no workspace, like a fresh self-hosted install.
 */

const OWNER = { workspaceName: "Lumen Plugins", name: "Sara Malik", email: "Sara@Lumen.example", password: "lumen-owner-2026", timezone: "Europe/London" };

async function status(): Promise<InstallStatus> {
  return (await (await callApi("/install")).json()) as InstallStatus;
}

describe("first-run setup", () => {
  it("checks the details, creates the workspace and its owner, signs in, and then closes for good", async () => {
    expect(await status()).toEqual({ needsSetup: true });

    const weak = await callApi("/install", jsonRequest("POST", { ...OWNER, password: "short" }));
    expect(weak.status).toBe(400);
    const badZone = await callApi("/install", jsonRequest("POST", { ...OWNER, timezone: "Nowhere/Here" }));
    expect(badZone.status).toBe(400);

    const response = await callApi("/install", jsonRequest("POST", OWNER));
    expect(response.status).toBe(200);
    const owner = (await response.json()) as Agent;
    expect(owner).toMatchObject({ name: "Sara Malik", email: "sara@lumen.example", roleId: "owner", status: "active" });
    const cookie = sessionCookieFrom(response);
    const roles = (await (await callApi("/roles", withCookie(cookie))).json()) as Role[];
    expect(roles.map((role) => role.id)).toEqual(["owner", "admin", "agent"]);

    expect(await status()).toEqual({ needsSetup: false });
    const again = await callApi("/install", jsonRequest("POST", { ...OWNER, email: "someone@else.example" }));
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ message: "This install is set up already. Sign in instead, or ask its owner for an invite." });
  });

  it("stays closed whoever made the workspace", async () => {
    await addWorkspace();
    expect(await status()).toEqual({ needsSetup: false });
  });
});
