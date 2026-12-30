import type { Id, StoredWidgetSettings, WidgetContactMessage } from "../../shared/types";
import { contactFormProblems, type ContactFormValues } from "../../shared/widget";
import type { Db } from "../db/client";
import { helpCentreTranslator } from "../help-centre/i18n";
import { RequestError } from "../lib/errors";
import { runAfterAnswer } from "../lib/after-answer";
import { announceCustomerConversation, saveCustomerConversation } from "./customer-conversations";

/**
 * Whether this IP address may send the contact form again: the widget's and the help
 * centre's share one limit, WIDGET_CONTACT_SENDS (5 a minute, wrangler.jsonc). Counted
 * before the form is checked, so every try counts.
 */
export async function contactSendAllowed(env: Env, ipAddress: string | undefined): Promise<boolean> {
  const { success } = await env.WIDGET_CONTACT_SENDS.limit({ key: ipAddress ?? "unknown" });
  return success;
}

/**
 * A customer's message from the contact form, in the website widget or on the help
 * centre's Contact us page: a new conversation on the "widget" channel, in the
 * workspace's first mailbox. The caller checks the form with contactFormProblems
 * (shared/widget.ts). The customer hears back once the message is saved; rules, automatic
 * replies and alerts follow after the answer. An empty subject
 * lets the message's first line stand in. `turnstilePassed` says whether the form
 * passed the spam check, which decides whether automatic replies may email the address
 * it gives (domain/automatic-replies.ts). `widgetVisitorId` is the widget visitor who sent it, null from the help centre.
 */
export async function receiveContactForm(
  env: Env,
  db: Db,
  workspaceId: Id,
  input: ContactFormValues,
  turnstilePassed: boolean,
  widgetVisitorId: Id | null,
  now: Date,
): Promise<void> {
  const conversation = await saveCustomerConversation(
    db,
    workspaceId,
    {
      channel: "widget",
      customer: { email: input.email, name: input.name },
      subject: input.subject,
      body: input.message,
      attachmentIds: [],
      sentFrom: null,
      turnstilePassed,
      widgetVisitorId,
    },
    now,
  );
  runAfterAnswer("announcing a contact form message", announceCustomerConversation(env, db, workspaceId, conversation));
}

// ---------- The widget's form ----------

/** What the form asked for, trimmed. A field the settings hide is left empty, whatever was sent. */
function formValues(message: WidgetContactMessage, settings: StoredWidgetSettings): ContactFormValues {
  let name = message.name.trim();
  if (settings.nameField === "hidden") {
    name = "";
  }
  let subject = message.subject.trim();
  if (settings.subjectField === "hidden") {
    subject = "";
  }
  return { name, email: message.email.trim(), subject, message: message.message.trim() };
}

/** The widget's form, ready to use, whether it starts a chat or sends a message. Refused, in the workspace's language, when something is missing. */
export function checkedFormValues(message: WidgetContactMessage, settings: StoredWidgetSettings, language: string): ContactFormValues {
  const values = formValues(message, settings);
  const problems = contactFormProblems(values, settings);
  if (problems.length > 0) {
    const t = helpCentreTranslator(language);
    throw new RequestError(400, t(`widget:form.errors.${problems[0]}`));
  }
  return values;
}
