import { and, eq } from "drizzle-orm";
import type { AiDraft, Id, Message, Ticket } from "../../shared/types";
import type { Db } from "../db/client";
import { customers } from "../db/schema";
import { readAiSettings } from "../domain/ai-settings";
import { getFullTicket } from "../domain/ticket-records";
import type { SignedInMember } from "../env";
import { notFound } from "../lib/errors";
import { AiError, toRequestError } from "./errors";
import { findRelevantArticles, loadHelpCentreArticles, type KnowledgeArticle } from "./knowledge";
import { draftInstructions, draftPrompt } from "./prompts";
import { checkAiIsOn, runAiTask } from "./teammate";

/**
 * The composer's "Draft with AI": the next reply to the customer, from the conversation,
 * the customer, and (with "Answer from the knowledge base" on) the help-centre articles
 * closest to it. The agent reads and edits it before anything is sent.
 */

const MAX_OUTPUT_TOKENS = 8_000;
/** An agent is waiting on the button. */
const TIMEOUT_MS = 60_000;

async function findCustomer(db: Db, workspaceId: Id, customerId: Id) {
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)) });
  if (!customer) {
    throw notFound("customer");
  }
  return customer;
}

/** The newest thing the customer wrote, which the reply answers. */
function latestCustomerMessage(thread: Message[]): string {
  for (let index = thread.length - 1; index >= 0; index -= 1) {
    if (thread[index].kind === "customer") {
      return thread[index].body;
    }
  }
  return "";
}

async function articlesFor(db: Db, workspaceId: Id, ticket: Ticket, appUrl: string, useKnowledgeBase: boolean): Promise<KnowledgeArticle[]> {
  if (!useKnowledgeBase) {
    return [];
  }
  const articles = await loadHelpCentreArticles(db, workspaceId, appUrl);
  return findRelevantArticles(articles, `${ticket.subject}\n${latestCustomerMessage(ticket.messages)}`);
}

export async function draftAiReply(env: Env, db: Db, member: SignedInMember, ticketId: Id, appUrl: string, now: Date): Promise<AiDraft> {
  const workspaceId = member.workspace.id;
  const settings = await readAiSettings(db, workspaceId);
  checkAiIsOn(settings);
  const ticket = await getFullTicket(db, workspaceId, ticketId);
  const customer = await findCustomer(db, workspaceId, ticket.customerId);
  const prompt = draftPrompt({
    workspaceName: member.workspace.name,
    subject: ticket.subject,
    customer: { name: customer.name, email: customer.email, company: customer.company },
    thread: ticket.messages,
    articles: await articlesFor(db, workspaceId, ticket, appUrl, settings.useKnowledgeBase),
  });
  const task = {
    feature: "draft_reply" as const,
    instructions: draftInstructions(member.workspace.name),
    prompt,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    timeoutMs: TIMEOUT_MS,
  };
  try {
    return { draft: await runAiTask(env, db, workspaceId, settings, task, now) };
  } catch (error) {
    if (error instanceof AiError) {
      throw toRequestError(error);
    }
    throw error;
  }
}
