import type { Id } from "../../shared/types";
import type { ContactFormValues } from "../../shared/widget";
import type { Db } from "../db/client";
import { createCustomerConversation, type CustomerConversation } from "./customer-conversations";

/**
 * A customer's message from the contact form, in the website widget or on the help
 * centre's Contact us page: a new conversation on the "widget" channel, in the
 * workspace's first mailbox. The caller checks the form with contactFormProblems
 * (shared/widget.ts); createCustomerConversation does the rest. An empty subject
 * lets the message's first line stand in.
 */
export async function receiveContactForm(env: Env, db: Db, workspaceId: Id, input: ContactFormValues, now: Date): Promise<CustomerConversation> {
  return createCustomerConversation(
    env,
    db,
    workspaceId,
    {
      channel: "widget",
      customer: { email: input.email, name: input.name },
      subject: input.subject,
      body: input.message,
      attachmentIds: [],
    },
    now,
  );
}
