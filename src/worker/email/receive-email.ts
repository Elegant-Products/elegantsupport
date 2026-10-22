/**
 * Inbound email from Cloudflare Email Routing: a rule sends the support addresses'
 * mail to this Worker's email handler. The email work parses the message here and
 * hands it to the core (find the mailbox, the customer and the ticket). Until then
 * the message is refused, so the sender gets a bounce rather than silence.
 */
export async function receiveEmail(message: ForwardableEmailMessage): Promise<void> {
  message.setReject("This helpdesk can't receive email yet.");
}
