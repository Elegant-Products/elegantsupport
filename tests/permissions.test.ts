import { describe, expect, it } from "vitest";
import { registerPermission } from "../src/worker/auth/permissions";
import { hasPermission, toRole } from "../src/worker/domain/workspace";
import type { SignedInMember } from "../src/worker/env";
import { addAgent, addWorkspace, callApi, signInAs, withCookie } from "./support/world";

function memberWith(permissions: SignedInMember["role"]["permissions"]): SignedInMember {
  return {
    agent: { id: "ag_1", userId: "us_1", name: "Sara Malik", email: "sara@example.com" },
    workspace: { id: "ws_1", name: "Lumen", defaultLanguage: "en", timezone: "Europe/London", brandColor: "#2563a8", logoUrl: null },
    role: { id: "agent", name: "Agent", description: "", permissions, builtIn: true, trashedAt: null },
  };
}

describe("permissions", () => {
  it("are exactly the role's permissions", () => {
    const member = memberWith(["editKnowledgeBase", "workTickets"]);
    expect(hasPermission(member, "workTickets")).toBe(true);
    expect(hasPermission(member, "manageSettings")).toBe(false);
  });

  it("keep a role without workTickets out of the inbox", async () => {
    const agent = await addAgent(await addWorkspace(), { roleId: "writers" });
    const cookie = await signInAs(agent);
    const response = await callApi("/tickets?view=all", withCookie(cookie));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: "Your role doesn't allow this. Ask an admin if you need it." });
  });

  it("let a role with workTickets into the inbox", async () => {
    const agent = await addAgent(await addWorkspace(), { roleId: "agent" });
    const cookie = await signInAs(agent);
    const response = await callApi("/tickets?view=all", withCookie(cookie));
    expect(response.status).toBe(200);
  });
});

// How an extension (the cloud) adds a permission to the type.
declare module "../src/shared/types" {
  interface RolePermissions {
    manageBilling: true;
  }
}

describe("the permission registry", () => {
  it("leaves out permissions nobody registered, and gives built-in roles what extensions grant them", () => {
    const customRow = {
      workspaceId: "ws_1",
      id: "billing_team",
      name: "Billing",
      description: "",
      permissions: ["manageBilling", "workTickets"],
      builtIn: false,
      trashedAt: null,
    };
    const ownerRow = { workspaceId: "ws_1", id: "owner", name: "Owner", description: "", permissions: [], builtIn: true, trashedAt: null };
    expect(toRole(customRow).permissions).toEqual(["workTickets"]);

    registerPermission({ permission: "manageBilling", grantedTo: ["owner"] });
    expect(toRole(customRow).permissions).toEqual(["manageBilling", "workTickets"]);
    expect(toRole(ownerRow).permissions).toContain("manageBilling");
  });
});
