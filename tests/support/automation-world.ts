import type { BusinessHours, Id, TimeRange } from "../../src/shared/types";
import { savedReplies, teamMembers, teams } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { addAgent, addWorkspace, db, signInAs } from "./world";

/** Test data for automations, ratings, webhooks and API keys, on top of world.ts. */

const NOW = new Date().toISOString();

/** A workspace with an Admin (Manage settings) and an Agent (no settings), both signed in. */
export async function workspaceWithAdmin() {
  const workspaceId = await addWorkspace();
  const admin = await addAgent(workspaceId, { roleId: "admin" });
  const agent = await addAgent(workspaceId);
  return { workspaceId, admin, agent, adminCookie: await signInAs(admin), agentCookie: await signInAs(agent) };
}

/** A team whose members join in the order given. */
export async function addTeam(workspaceId: Id, memberIds: Id[]): Promise<Id> {
  const teamId = newId("tm");
  await db.insert(teams).values({ id: teamId, workspaceId, name: teamId, description: "", createdAt: NOW, trashedAt: null });
  for (const agentId of memberIds) {
    await db.insert(teamMembers).values({ workspaceId, teamId, agentId });
  }
  return teamId;
}

export async function addSavedReply(workspaceId: Id, body: string): Promise<Id> {
  const savedReplyId = newId("sr");
  await db.insert(savedReplies).values({ id: savedReplyId, workspaceId, name: savedReplyId, body, usageCount: 0, createdAt: NOW, trashedAt: null });
  return savedReplyId;
}

function everyDay(ranges: TimeRange[]): BusinessHours["days"] {
  return { monday: ranges, tuesday: ranges, wednesday: ranges, thursday: ranges, friday: ranges, saturday: ranges, sunday: ranges };
}

/** Open 09:00 to 17:00 UTC every day, with the out-of-hours reply on. */
export function nineToFive(): BusinessHours {
  return {
    timezone: "UTC",
    days: everyDay([{ start: "09:00", end: "17:00" }]),
    holidays: [],
    awayReply: { enabled: true, answersEmail: true, body: "We're closed right now. We'll reply in the morning." },
  };
}

/** A moment the nine-to-five team is open, and one it is closed. */
export const DURING_HOURS = new Date("2026-10-21T12:00:00Z");
export const AFTER_HOURS = new Date("2026-10-21T22:00:00Z");
