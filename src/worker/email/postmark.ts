/**
 * Postmark's HTTP API (https://postmarkapp.com/developer): sending with the server
 * token, and the sender domains' DNS records with the account token. Only email/
 * calls this; everything else sends through email/send.ts.
 */

const API = "https://api.postmarkapp.com";

/** Postmark refused the email itself (a bad address, a sender it hasn't verified): sending it again won't help. */
export class PermanentSendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentSendError";
  }
}

interface PostmarkError {
  ErrorCode?: number;
  Message?: string;
}

async function errorText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as PostmarkError;
    return `Postmark answered ${response.status}: ${body.Message ?? "no message"} (code ${body.ErrorCode ?? "none"})`;
  } catch {
    return `Postmark answered ${response.status}`;
  }
}

// ---------- Sending ----------

export interface PostmarkAttachment {
  Name: string;
  Content: string;
  ContentType: string;
}

export interface PostmarkEmail {
  From: string;
  To: string;
  ReplyTo?: string;
  Subject: string;
  TextBody: string;
  HtmlBody?: string;
  Headers: { Name: string; Value: string }[];
  Attachments: PostmarkAttachment[];
  MessageStream: "outbound";
}

/**
 * Sends one email and returns Postmark's MessageID. 422 means Postmark refused the
 * email itself, which no retry fixes; anything else (a timeout, a 5xx, a rate limit)
 * is worth trying again.
 */
export async function postmarkSend(serverToken: string, email: PostmarkEmail): Promise<string> {
  const response = await fetch(`${API}/email`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": serverToken },
    body: JSON.stringify(email),
  });
  if (response.status === 422) {
    throw new PermanentSendError(await errorText(response));
  }
  if (!response.ok) {
    throw new Error(await errorText(response));
  }
  const body = (await response.json()) as { MessageID: string };
  return body.MessageID;
}

// ---------- Sender domains ----------

/** The parts of Postmark's domain details the Mailboxes page shows. */
export interface PostmarkDomain {
  ID: number;
  Name: string;
  DKIMVerified: boolean;
  DKIMHost: string;
  DKIMTextValue: string;
  DKIMPendingHost: string;
  DKIMPendingTextValue: string;
  ReturnPathDomain: string;
  ReturnPathDomainCNAMEValue: string;
  ReturnPathDomainVerified: boolean;
}

async function accountRequest<Result>(accountToken: string, method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<Result> {
  const init: RequestInit = {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Account-Token": accountToken },
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${API}${path}`, init);
  if (!response.ok) {
    throw new Error(await errorText(response));
  }
  return (await response.json()) as Result;
}

/** A domain's details, adding it to Postmark first (with a pm-bounces Return-Path) when it isn't there yet. */
export async function findOrAddDomain(accountToken: string, domainName: string): Promise<PostmarkDomain> {
  const list = await accountRequest<{ Domains: { ID: number; Name: string }[] }>(accountToken, "GET", "/domains?count=500&offset=0");
  const existing = list.Domains.find((domain) => domain.Name.toLowerCase() === domainName);
  if (existing) {
    return accountRequest<PostmarkDomain>(accountToken, "GET", `/domains/${existing.ID}`);
  }
  return accountRequest<PostmarkDomain>(accountToken, "POST", "/domains", { Name: domainName, ReturnPathDomain: `pm-bounces.${domainName}` });
}

/** Asks Postmark to look up the domain's DKIM and Return-Path records now, and returns what it found. */
export async function verifyDomain(accountToken: string, domainId: number): Promise<PostmarkDomain> {
  await accountRequest<PostmarkDomain>(accountToken, "PUT", `/domains/${domainId}/verifyDkim`);
  return accountRequest<PostmarkDomain>(accountToken, "PUT", `/domains/${domainId}/verifyReturnPath`);
}
