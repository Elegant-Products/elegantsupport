import type { Agent, Id } from "../../shared/types";

/**
 * How an agent shows in an Avatar: their photo, or their initials when they
 * have none. Every place an agent appears spreads one of these into Avatar,
 * so a new photo shows everywhere at once.
 */

/** What Avatar needs to show a person: the name, for the initials and label, and the photo, if any. */
export interface AvatarPerson {
  name: string;
  photoUrl: string | null;
}

export function agentAvatar(agent: Pick<Agent, "name" | "avatarUrl">): AvatarPerson {
  return { name: agent.name, photoUrl: agent.avatarUrl };
}

/**
 * The avatar of whoever has this id, like a message's author: an agent's
 * photo when they have one. Anyone else (a customer, a rule) or an agent not
 * loaded yet shows the given name's initials.
 */
export function avatarForPerson(agents: Agent[] | undefined, personId: Id, name: string): AvatarPerson {
  const agent = agents?.find((candidate) => candidate.id === personId);
  if (agent) {
    return agentAvatar(agent);
  }
  return { name, photoUrl: null };
}
