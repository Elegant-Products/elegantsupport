import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { createCustomerConversation, type CustomerConversation } from "./customer-conversations";

/**
 * A customer's message from the help centre's contact form: a new conversation on
 * the "widget" channel, in the workspace's first mailbox. The page checks the form
 * (help-centre/contact-page.tsx); createCustomerConversation does the rest.
 */

export interface ContactFormInput {
  /** Empty when the form doesn't ask for it. */
  name: string;
  email: string;
  /** Empty when the form doesn't ask for it; the message's first line stands in. */
  subject: string;
  message: string;
}

export async function receiveContactForm(env: Env, db: Db, workspaceId: Id, input: ContactFormInput, now: Date): Promise<CustomerConversation> {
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
