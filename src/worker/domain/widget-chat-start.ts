import type { Id, StoredWidgetSettings, WidgetChatSession, WidgetContactMessage } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { notifyAgent } from "../hooks/realtime";
import { runAfterAnswer } from "../lib/after-answer";
import { RequestError } from "../lib/errors";
import { answeringAgents } from "./chat-team";
import { checkedFormValues } from "./contact-form";
import { announceCustomerConversation, saveCustomerConversation, type CustomerConversation } from "./customer-conversations";
import { getTicketSummary } from "./ticket-records";
import { checkHuman, createChatSession, findOpenWidget, type WidgetCaller } from "./widget-access";
import { getWidgetChat } from "./widget-chat";
import { visitorForBrowser } from "./widget-visitors";

/**
 * The widget's form while live chat is on: a new chat ticket, its customer (found by
 * email, or added), and the session token the widget uses from then on. It starts whether
 * or not anyone is online: a customer who leaves gets the replies by email
 * (email/reply-email.ts). The ticket belongs to this browser's visitor
 * (widget-visitors.ts), so it shows in their conversations on later visits. Every
 * teammate who can work tickets hears about it.
 */

/** Turnstile's token is checked last, so a start refused for another reason doesn't spend it. */
export async function startWidgetChat(env: Env, db: Db, caller: WidgetCaller, message: WidgetContactMessage, now: Date): Promise<WidgetChatSession> {
  const { workspace, settings } = await findOpenWidget(db, caller, now);
  checkLiveChatIsOn(settings);
  checkNotABot(message);
  const values = checkedFormValues(message, settings, workspace.defaultLanguage);
  const workspaceId = workspace.id;
  const turnstilePassed = await checkHuman(env, db, { workspaceId, settings }, { turnstileToken: message.turnstileToken, ip: caller.ip });

  const { visitor, token: visitorToken } = await visitorForBrowser(db, workspaceId, message.visitorToken, now);
  const conversation = await saveCustomerConversation(
    db,
    workspaceId,
    {
      channel: "chat",
      customer: { name: values.name, email: values.email },
      subject: values.subject,
      body: values.message,
      attachmentIds: [],
      turnstilePassed,
      widgetVisitorId: visitor.id,
    },
    now,
  );
  const ticketId = conversation.ticketId;
  const session = await createChatSession(db, workspaceId, ticketId, now);
  await runTogether(db, [session.statement]);

  runAfterAnswer("announcing a new chat", announceChat(env, db, workspaceId, conversation));
  return { token: session.token, chat: await getWidgetChat(db, { workspaceId, ticketId }), visitorToken };
}

function checkLiveChatIsOn(settings: StoredWidgetSettings): void {
  if (!settings.liveChat) {
    throw new RequestError(409, "Live chat was just turned off. Reload the page and send your message again.");
  }
}

/** People never see the "website" field. There is no chat to hand back, so a bot hears no instead of the form's quiet yes. */
function checkNotABot(message: WidgetContactMessage): void {
  if (message.website.trim() !== "") {
    throw new RequestError(403, "This message looks like spam, so it wasn't sent.");
  }
}

/**
 * Pops the chat up on every dashboard and runs the hooks, then notifies each teammate who
 * answers chats. An out-of-hours reply reaches the widget through the chat's event stream.
 */
async function announceChat(env: Env, db: Db, workspaceId: Id, conversation: CustomerConversation): Promise<void> {
  await announceCustomerConversation(env, db, workspaceId, conversation);
  const { ticketId } = conversation;
  const { subject } = await getTicketSummary(db, workspaceId, ticketId);
  const title = `${conversation.customer.name} started a chat`;
  for (const agent of await answeringAgents(db, workspaceId)) {
    await notifyAgent(env, db, workspaceId, { agentId: agent.id, kind: "chat_started", ticketId, title, body: subject });
  }
}
