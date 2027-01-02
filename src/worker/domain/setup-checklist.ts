import { and, count, eq, isNull } from "drizzle-orm";
import type { CoreSetupStepId, SetupChecklist } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, kbArticles, mailboxes, messages, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { widgetProgressOf } from "./widget-sites";

/**
 * The first-run checklist, worked out from the workspace's own data with the mock's
 * rules (web/api/mock/setup-checklist.ts), so a step ticks itself however it got done.
 * Hiding it is each agent's own choice.
 */

type StepCheck = (db: Db, member: SignedInMember) => Promise<boolean>;

/** Email is connected once a mailbox has received forwarded mail. Adding a mailbox alone doesn't count. */
async function hasMailboxReceivingMail(db: Db, member: SignedInMember): Promise<boolean> {
  const rows = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.workspaceId, member.workspace.id), eq(mailboxes.forwardingVerified, true)))
    .limit(1);
  return rows.length > 0;
}

/** The widget is installed once it has loaded on a website that may show it. */
async function hasLiveWidget(db: Db, member: SignedInMember): Promise<boolean> {
  const progress = await widgetProgressOf(db, [member.workspace.id]);
  const widget = progress.get(member.workspace.id);
  return widget !== undefined && widget.liveSite !== null;
}

/** Anyone besides the signed-in agent, invited or already joined. */
async function hasTeammates(db: Db, member: SignedInMember): Promise<boolean> {
  const [row] = await db
    .select({ people: count() })
    .from(agents)
    .where(and(eq(agents.workspaceId, member.workspace.id), isNull(agents.trashedAt)));
  return row.people > 1;
}

async function hasPublishedArticle(db: Db, member: SignedInMember): Promise<boolean> {
  const rows = await db
    .select({ id: kbArticles.id })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, member.workspace.id), eq(kbArticles.status, "published"), isNull(kbArticles.trashedAt)))
    .limit(1);
  return rows.length > 0;
}

/** The step asks for a photo and a signature, so it's done once the signed-in agent has both. */
async function hasSetUpProfile(db: Db, member: SignedInMember): Promise<boolean> {
  const [row] = await db
    .select({ avatarUrl: users.avatarUrl, signature: agents.signature })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(eq(agents.id, member.agent.id));
  return row.avatarUrl !== null && row.signature !== "";
}

/** A reply the signed-in agent sent, on any conversation, including one they started. */
async function hasSentAReply(db: Db, member: SignedInMember): Promise<boolean> {
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.workspaceId, member.workspace.id), eq(messages.authorId, member.agent.id), eq(messages.kind, "reply")))
    .limit(1);
  return rows.length > 0;
}

const checks: Array<{ stepId: CoreSetupStepId; isDone: StepCheck }> = [
  { stepId: "connectEmail", isDone: hasMailboxReceivingMail },
  { stepId: "installWidget", isDone: hasLiveWidget },
  { stepId: "inviteTeam", isDone: hasTeammates },
  { stepId: "publishArticle", isDone: hasPublishedArticle },
  { stepId: "setUpProfile", isDone: hasSetUpProfile },
  { stepId: "sendFirstReply", isDone: hasSentAReply },
];

export async function getSetupChecklist(db: Db, member: SignedInMember): Promise<SetupChecklist> {
  const completedSteps: CoreSetupStepId[] = [];
  for (const check of checks) {
    if (await check.isDone(db, member)) {
      completedSteps.push(check.stepId);
    }
  }
  const [agent] = await db.select({ dismissed: agents.setupChecklistDismissed }).from(agents).where(eq(agents.id, member.agent.id));
  return { completedSteps, dismissed: agent.dismissed };
}

/** Hides the checklist for the signed-in agent, or shows it again. Other agents keep their own choice. */
export async function setSetupChecklistDismissed(db: Db, member: SignedInMember, dismissed: boolean): Promise<SetupChecklist> {
  await db.update(agents).set({ setupChecklistDismissed: dismissed }).where(eq(agents.id, member.agent.id));
  return getSetupChecklist(db, member);
}
