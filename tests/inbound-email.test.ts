import { env } from "cloudflare:workers";
import { and, asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { OriginalEmail } from "../src/shared/types";
import { attachments, customers, emailMessages, mailboxes, messages, tickets } from "../src/worker/db/schema";
import { mayEmailAutomatically } from "../src/worker/domain/automatic-replies";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { splitLinks } from "../src/shared/links";
import { htmlToText, withoutQuotedHistory } from "../src/worker/email/reply-text";
import { addMailbox, customerWrites, deliver, rawEmail, ticketRow, ticketsOf, TINY_PNG_BASE64 } from "./support/email-world";
import { addSavedReply, workspaceWithAdmin } from "./support/automation-world";
import { addWorkspace, callApi, db, jsonRequest, withCookie } from "./support/world";

async function threadOf(ticketId: string) {
  return db
    .select()
    .from(messages)
    .where(eq(messages.ticketId, ticketId))
    .orderBy(asc(messages.createdAt), asc(sql`${messages}.rowid`));
}

describe("an email to a mailbox", () => {
  it("starts a ticket from a new customer and verifies the mailbox's forwarding", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    const result = await customerWrites(mailbox, {
      from: "Marco Rossi <Marco@Example.com>",
      messageId: "first@mail.example.com",
      body: "The button stays grey.\n\nSent from my iPhone",
    });
    expect(result.rejectedWith).toBeNull();

    const [ticket] = await ticketsOf(workspaceId);
    expect(ticket).toMatchObject({ subject: "Checkout button stays greyed out", status: "open", channel: "email", unread: true, messageCount: 1 });
    expect(ticket.number).toBe(1);
    expect(ticket.preview).toBe("The button stays grey.");
    const [customer] = await db.select().from(customers).where(eq(customers.workspaceId, workspaceId));
    expect(customer).toMatchObject({ name: "Marco Rossi", email: "marco@example.com" });
    const [message] = await threadOf(ticket.id);
    expect(message).toMatchObject({ kind: "customer", authorId: customer.id, body: "The button stays grey." });

    const [record] = await db.select().from(emailMessages).where(eq(emailMessages.ticketId, ticket.id));
    expect(record).toMatchObject({ direction: "inbound", headerMessageId: "first@mail.example.com", messageId: message.id });
    const original = await env.FILES.get(record.originalStorageKey ?? "");
    expect(await original?.text()).toContain("Sent from my iPhone");

    const [box] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailbox.mailboxId));
    expect(box.forwardingVerified).toBe(true);
  });

  it("lands in the mailbox it was sent to, its first line standing in for a missing subject", async () => {
    const workspaceId = await addWorkspace();
    await addMailbox(workspaceId);
    const billing = await addMailbox(workspaceId);
    await customerWrites(billing, { from: "ana@example.com", subject: "", body: "Please resend my invoice.\nThanks" });
    const [ticket] = await ticketsOf(workspaceId);
    expect(ticket).toMatchObject({ mailboxId: billing.mailboxId, subject: "Please resend my invoice." });
  });

  it("is refused at an address no mailbox has", async () => {
    const result = await deliver(rawEmail({ from: "a@example.com", to: "nobody@inbound.example.com" }), {
      from: "a@example.com",
      to: "nobody@inbound.example.com",
    });
    expect(result.rejectedWith).toBe("There's no mailbox at this address.");
  });

  it("keeps its attachments, but not programs", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "a@example.com", attachment: { fileName: "screenshot.png", contentType: "image/png", base64: TINY_PNG_BASE64 } });
    await customerWrites(mailbox, {
      from: "b@example.com",
      attachment: { fileName: "setup.exe", contentType: "application/octet-stream", base64: "TVqQAAMAAAAEAAAA" },
    });

    const stored = await db.select().from(attachments).where(eq(attachments.workspaceId, workspaceId));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ fileName: "screenshot.png", contentType: "image/png", width: 1, height: 1 });
    expect(stored[0].storageKey.startsWith(`${workspaceId}/attachments/`)).toBe(true);
    expect(await env.FILES.get(stored[0].storageKey)).not.toBeNull();
  });
});

describe("a website form's email, with the visitor in Reply-To", () => {
  const FORM_SENDER = "David Frank via Acme <contact@acme-site.example>";
  const FORM_BODY = "Reason: Something else\nFrom: David Frank <david@example.com>\n\nI can't log in.";

  it("starts the visitor's ticket with the whole message, and says which address sent it", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: FORM_SENDER, headers: ["Reply-To: David Frank <David@Example.com>"], body: FORM_BODY });
    await customerWrites(mailbox, { from: FORM_SENDER, headers: ["Reply-To: Tim Cole <tim@example.com>"] });

    const people = await db.select().from(customers).where(eq(customers.workspaceId, workspaceId));
    expect(people.map((person) => person.email).sort()).toEqual(["david@example.com", "tim@example.com"]);
    const david = people.find((person) => person.email === "david@example.com");
    const ticket = (await ticketsOf(workspaceId)).find((row) => row.customerId === david?.id);
    const full = await getFullTicket(db, workspaceId, ticket?.id ?? "");
    expect(full).toMatchObject({ customerName: "David Frank", customerEmailConfirmed: false });
    expect(full.messages[0]).toMatchObject({ authorName: "David Frank", sentBy: "contact@acme-site.example", body: FORM_BODY });
  });

  it("gets no automatic reply until the visitor has written in from the address", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    const formEmail = { from: FORM_SENDER, headers: ["Reply-To: david@example.com"] };
    await customerWrites(mailbox, { ...formEmail, messageId: "form@example.com" });
    const [ticket] = await ticketsOf(workspaceId);
    const summary = await getFullTicket(db, workspaceId, ticket.id);
    expect(await mayEmailAutomatically(db, workspaceId, summary)).toBe("unverifiedAddress");

    await customerWrites(mailbox, { from: "david@example.com", inReplyTo: "form@example.com" });
    expect(await ticketsOf(workspaceId)).toHaveLength(1);
    expect(await mayEmailAutomatically(db, workspaceId, summary)).toBe("yes");
  });

  it("goes by From when Reply-To repeats it or is one of our own mailboxes", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "marco@example.com", headers: ["Reply-To: Marco@example.com"] });
    await customerWrites(mailbox, { from: "marco@example.com", headers: [`Reply-To: ${mailbox.supportAddress}`] });
    const people = await db.select().from(customers).where(eq(customers.workspaceId, workspaceId));
    expect(people.map((person) => person.email)).toEqual(["marco@example.com"]);
    for (const ticket of await ticketsOf(workspaceId)) {
      expect(ticket.customerFromReplyTo).toBe(false);
    }
  });
});

describe("a customer's reply", () => {
  it("finds its ticket by In-Reply-To, reopens it when closed, and ends a snooze", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "marco@example.com", messageId: "one@example.com" });
    const [ticket] = await ticketsOf(workspaceId);
    await db.update(tickets).set({ status: "closed", unread: false }).where(eq(tickets.id, ticket.id));

    await customerWrites(mailbox, {
      from: "marco@example.com",
      messageId: "two@example.com",
      inReplyTo: "one@example.com",
      body: "Still broken.\n\nOn Tue, Sara wrote:\n> Try again",
    });
    let row = await ticketRow(workspaceId, ticket.id);
    expect(row).toMatchObject({ status: "open", unread: true, preview: "Still broken." });
    let thread = await threadOf(ticket.id);
    expect(thread.map((message) => message.event ?? message.kind)).toEqual(["customer", "customer", "reopened"]);
    expect(thread[1].body).toBe("Still broken.");

    await db.update(tickets).set({ snoozedUntil: "2099-01-01T00:00:00.000Z" }).where(eq(tickets.id, ticket.id));
    await customerWrites(mailbox, { from: "marco@example.com", messageId: "three@example.com", references: "<one@example.com> <two@example.com>" });
    row = await ticketRow(workspaceId, ticket.id);
    expect(row.snoozedUntil).toBeNull();
    thread = await threadOf(ticket.id);
    expect(thread.at(-1)?.event).toBe("snoozeEnded");
    expect(await ticketsOf(workspaceId)).toHaveLength(1);
  });

  it("keeps a reply from another address in the ticket under its own sender, and says who sent it", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "Marco Rossi <marco@example.com>", messageId: "start-other@example.com" });
    const [ticket] = await ticketsOf(workspaceId);
    await customerWrites(mailbox, {
      from: "Mallory <Mallory@Elsewhere.example>",
      messageId: "other@example.com",
      inReplyTo: "start-other@example.com",
      body: "Refund me instead.",
    });
    await customerWrites(mailbox, { from: "MARCO@example.com", messageId: "own@example.com", inReplyTo: "other@example.com", body: "That wasn't me." });

    expect(await ticketsOf(workspaceId)).toHaveLength(1);
    const full = await getFullTicket(db, workspaceId, ticket.id);
    const customerMessages = full.messages.filter((message) => message.kind === "customer");
    expect(customerMessages.map((message) => [message.authorName, message.sentBy])).toEqual([
      ["Marco Rossi", null],
      ["Mallory", "mallory@elsewhere.example"],
      ["Marco Rossi", null],
    ]);
  });

  it("finds its ticket by the reply address's +tag when the headers are gone", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "marco@example.com" });
    const [ticket] = await ticketsOf(workspaceId);
    const replyAddress = mailbox.inboundAddress.replace("@", `+${ticket.id}@`);
    await deliver(rawEmail({ from: "marco@example.com", to: replyAddress, subject: "Re: help" }), { from: "marco@example.com", to: replyAddress });
    expect(await ticketsOf(workspaceId)).toHaveLength(1);
    expect((await ticketRow(workspaceId, ticket.id)).messageCount).toBe(2);
  });

  it("goes on in the ticket its ticket was merged into", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "marco@example.com", messageId: "old@example.com", subject: "Old" });
    await customerWrites(mailbox, { from: "marco@example.com", messageId: "new@example.com", subject: "New" });
    const all = await ticketsOf(workspaceId);
    const old = all.find((ticket) => ticket.subject === "Old");
    const target = all.find((ticket) => ticket.subject === "New");
    if (!old || !target) {
      throw new Error("Both tickets should exist.");
    }
    await db.update(tickets).set({ mergedIntoTicketId: target.id, status: "closed" }).where(eq(tickets.id, old.id));
    await customerWrites(mailbox, { from: "marco@example.com", inReplyTo: "old@example.com" });
    expect((await ticketRow(workspaceId, target.id)).messageCount).toBe(2);
    expect((await ticketRow(workspaceId, old.id)).messageCount).toBe(1);
  });
});

describe("loop and duplicate protection", () => {
  it("drops auto-replies, bulk mail, bounces, our own mail and repeats, without a bounce", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    const autoReply = await customerWrites(mailbox, { from: "a@example.com", headers: ["Auto-Submitted: auto-replied"] });
    await customerWrites(mailbox, { from: "b@example.com", headers: ["Precedence: bulk"] });
    await deliver(rawEmail({ from: "mailer-daemon@example.com", to: mailbox.supportAddress }), { from: "", to: mailbox.inboundAddress });
    await customerWrites(mailbox, { from: mailbox.supportAddress });
    expect(autoReply.rejectedWith).toBeNull();
    expect(await ticketsOf(workspaceId)).toHaveLength(0);

    await customerWrites(mailbox, { from: "c@example.com", headers: ["Auto-Submitted: no"], messageId: "same@example.com" });
    await customerWrites(mailbox, { from: "c@example.com", messageId: "same@example.com" });
    expect(await ticketsOf(workspaceId)).toHaveLength(1);
  });

  it("drops mail with an auto-reply header, but keeps no-reply senders", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "a@example.com", headers: ["X-Autoreply: yes"] });
    await customerWrites(mailbox, { from: "b@example.com", headers: ["X-Autorespond: Out of office"] });
    expect(await ticketsOf(workspaceId)).toHaveLength(0);

    await customerWrites(mailbox, { from: "c@example.com", headers: ["X-Auto-Response-Suppress: All"] });
    await customerWrites(mailbox, { from: "No-Reply@shop.example.com" });
    expect(await ticketsOf(workspaceId)).toHaveLength(2);
  });

  it("makes Gmail's forwarding confirmation a ticket, without verifying the mailbox or replying to it", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const mailbox = await addMailbox(workspaceId);
    const savedReplyId = await addSavedReply(workspaceId, "Thanks, we got your message.");
    const rule = {
      name: "Reply to everyone",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: [{ kind: "sendSavedReply", savedReplyId }],
    };
    expect((await callApi("/automation-rules", jsonRequest("POST", rule, adminCookie))).status).toBe(200);

    await customerWrites(mailbox, { from: "Gmail Team <forwarding-noreply@google.com>", subject: "(#123456789) Gmail Forwarding Confirmation" });
    const [ticket] = await ticketsOf(workspaceId);
    expect(ticket.messageCount).toBe(1);
    const [box] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailbox.mailboxId));
    expect(box.forwardingVerified).toBe(false);
  });
});

describe("workspace isolation", () => {
  it("never threads into another workspace's ticket", async () => {
    const theirs = await addWorkspace();
    const theirMailbox = await addMailbox(theirs);
    await customerWrites(theirMailbox, { from: "marco@example.com", messageId: "private@example.com" });
    const [theirTicket] = await ticketsOf(theirs);

    const mine = await addWorkspace();
    const myMailbox = await addMailbox(mine);
    await customerWrites(myMailbox, { from: "marco@example.com", inReplyTo: "private@example.com" });
    const tagged = myMailbox.inboundAddress.replace("@", `+${theirTicket.id}@`);
    await deliver(rawEmail({ from: "marco@example.com", to: tagged }), { from: "marco@example.com", to: tagged });

    expect(await ticketsOf(mine)).toHaveLength(2);
    expect((await ticketRow(theirs, theirTicket.id)).messageCount).toBe(1);
    const theirCustomers = await db
      .select()
      .from(customers)
      .where(and(eq(customers.workspaceId, theirs), eq(customers.email, "marco@example.com")));
    expect(theirCustomers).toHaveLength(1);
  });
});

describe("cutting quoted history", () => {
  it("keeps the customer's words and drops the quote and signature", () => {
    expect(withoutQuotedHistory("Thanks!\n\nOn Tue, 3 Mar 2026 at 10:02, Sara <sara@acme.com>\nwrote:\n> Hi")).toBe("Thanks!");
    expect(withoutQuotedHistory("Works now.\n-- \nMarco Rossi\nAcme")).toBe("Works now.");
    expect(withoutQuotedHistory("Yes\n\n-----Original Message-----\nFrom: Sara")).toBe("Yes");
    expect(withoutQuotedHistory("> only a quote")).toBe("> only a quote");
  });

  it("drops Zoho Mail's quote, which has dashes around its header and no colon", () => {
    const zohoReply = "test reply\n\n---- On Tue, 01 Dec 2026 20:51:01 +0500 Asad <hello@getassistant.io> wrote ----\n\ntest";
    expect(withoutQuotedHistory(zohoReply)).toBe("test reply");
  });

  it("drops German, French and Spanish quotes, including Gmail's two-line wrap", () => {
    const german = "Danke!\n\nAm 01.12.2026 um 20:51 schrieb Asad <hello@acme.com>:\n> Hallo";
    const french = "Merci !\n\nLe mar. 1 déc. 2026 à 20:51, Asad <hello@acme.com> a écrit :\n> Bonjour";
    const spanish = "¡Gracias!\n\nEl mar, 1 dic 2026 a las 20:51, Asad (<hello@acme.com>)\nescribió:\n> Hola";
    expect(withoutQuotedHistory(german)).toBe("Danke!");
    expect(withoutQuotedHistory(french)).toBe("Merci !");
    expect(withoutQuotedHistory(spanish)).toBe("¡Gracias!");
  });

  it("cuts at the old email's headers, but keeps a form's From line and the message under it", () => {
    const outlook = "Thanks!\n\nFrom: Sara <sara@acme.com>\nSent: Tuesday, 1 December 2026 20:51\nTo: Marco\nSubject: Re: Help\n\nHi Marco";
    expect(withoutQuotedHistory(outlook)).toBe("Thanks!");
    const form = "Reason: Something else\nFrom: David Frank <david@example.com>\n\nI can't log in.\nTo: be clear, since Monday.";
    expect(withoutQuotedHistory(form)).toBe(form);
  });

  it("keeps a line that only starts like a quote header", () => {
    expect(withoutQuotedHistory("Le plan est bon.\nEl martes funciona.")).toBe("Le plan est bon.\nEl martes funciona.");
  });
});

describe("an HTML-only email as text", () => {
  it("leaves no gaps where the layout's nested tables were", () => {
    const html = `<table>
      <tr>
        <td>
          <table>
            <tr>
              <td><h1>Your weekly report</h1></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td>&nbsp;</td>
      </tr>
      <tr>
        <td>
          <p>Hi, your report is ready.<br>
          We found some issues.</p>
        </td>
      </tr>
    </table>`;
    expect(htmlToText(html)).toBe("Your weekly report\n\nHi, your report is ready.\nWe found some issues.");
  });

  it("keeps where each link goes, so the thread can open it", () => {
    const report = '<p>Hi,</p><a href="https://acme.com/report?id=1&amp;week=52"><div>Open <b>report</b></div></a><p>Thanks</p>';
    const text = htmlToText(report);
    expect(text).toBe("Hi,\nOpen report (https://acme.com/report?id=1&week=52)\nThanks");
    expect(splitLinks(text)[1]).toEqual({ text: "https://acme.com/report?id=1&week=52", href: "https://acme.com/report?id=1&week=52" });
    expect(htmlToText("<a class=x href='mailto:help@acme.com?subject=Hi'>Contact us</a>")).toBe("Contact us (help@acme.com)");
  });

  it("writes an address once when the link already reads as it, and shows both when they differ", () => {
    expect(htmlToText('<a href="https://www.acme.com/">acme.com</a>')).toBe("https://www.acme.com/");
    expect(htmlToText('On Tue, Sara &lt;<a href="mailto:sara@acme.com">sara@acme.com</a>&gt; wrote:')).toBe("On Tue, Sara <sara@acme.com> wrote:");
    expect(htmlToText('<a href="https://evil.example/">https://bank.example</a>')).toBe("https://bank.example (https://evil.example/)");
  });

  it("leaves out addresses that aren't web or email, and links around a picture", () => {
    expect(htmlToText('<a href="javascript:alert(1)">Click</a> <a href="#top">Top</a> <a>Plain</a>')).toBe("Click Top Plain");
    expect(htmlToText('Hello<a href="https://acme.com"><img src="logo.png"></a>')).toBe("Hello");
  });
});

describe("the original email", () => {
  const LOGO = `data:image/png;base64,${TINY_PNG_BASE64}`;

  function htmlEmail(to: string): string {
    return [
      "From: Marco Rossi <marco@example.com>",
      `To: ${to}`,
      "Subject: Weekly report",
      "MIME-Version: 1.0",
      'Content-Type: multipart/related; boundary="parts"',
      "",
      "--parts",
      "Content-Type: text/html; charset=utf-8",
      "",
      '<h1>Weekly report</h1><img src="cid:logo%40example"><img src="cid:logo@example.missing">',
      "--parts",
      "Content-Type: image/png",
      "Content-ID: <logo@example>",
      "Content-Disposition: inline",
      "Content-Transfer-Encoding: base64",
      "",
      TINY_PNG_BASE64,
      "--parts--",
      "",
    ].join("\r\n");
  }

  it("is read back with its own images, only by members of its workspace", async () => {
    const { workspaceId, agentCookie } = await workspaceWithAdmin();
    const mailbox = await addMailbox(workspaceId);
    await deliver(htmlEmail(mailbox.inboundAddress), { from: "marco@example.com", to: mailbox.inboundAddress });
    const [ticket] = await ticketsOf(workspaceId);
    const [message] = (await getFullTicket(db, workspaceId, ticket.id)).messages;
    expect(message.hasOriginalEmail).toBe(true);

    const path = `/messages/${message.id}/original-email`;
    const response = await callApi(path, withCookie(agentCookie));
    expect(response.headers.get("Content-Type")).toContain("application/json");
    const { html } = (await response.json()) as OriginalEmail;
    expect(html).toContain(`<h1>Weekly report</h1><img src="${LOGO}"><img src="cid:logo@example.missing">`);

    const stranger = await workspaceWithAdmin();
    expect((await callApi(path, withCookie(stranger.agentCookie))).status).toBe(404);
    expect((await callApi(path)).status).toBe(401);
  });
});
