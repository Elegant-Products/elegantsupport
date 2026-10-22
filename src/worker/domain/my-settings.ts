import { eq } from "drizzle-orm";
import type { Agent, AgentAvailability, AgentPreferences } from "../../shared/types";
import type { Db } from "../db/client";
import { agents } from "../db/schema";
import type { SignedInMember } from "../env";
import { getAgent } from "./agents";

/** The signed-in agent's own settings: live chat availability and their preferences (appearance, shortcuts, sidebar, notifications). */

export async function setAvailability(db: Db, member: SignedInMember, availability: AgentAvailability, now: Date): Promise<Agent> {
  await db.update(agents).set({ availability }).where(eq(agents.id, member.agent.id));
  return getAgent(db, member.workspace.id, member.agent.id, now);
}

export async function getPreferences(db: Db, member: SignedInMember): Promise<AgentPreferences> {
  const [agent] = await db.select({ preferences: agents.preferences }).from(agents).where(eq(agents.id, member.agent.id));
  return agent.preferences;
}

/** Replaces them whole: the dashboard always sends every preference. The route has checked their shape. */
export async function savePreferences(db: Db, member: SignedInMember, preferences: AgentPreferences): Promise<AgentPreferences> {
  await db.update(agents).set({ preferences }).where(eq(agents.id, member.agent.id));
  return preferences;
}
