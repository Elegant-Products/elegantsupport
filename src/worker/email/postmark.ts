/**
 * Postmark's HTTP API (https://postmarkapp.com/developer): sending with the server
 * token, and the sender domains' DNS records with the account token. Only email/
 * calls this; everything else sends through email/send.ts.
 */

const API = "https://api.postmarkapp.com";

/** Postmark refused the email itself (a bad address, a sender it hasn't verified): sending it again won't help. */
export class PermanentSendError extends Error {
  /** Postmark's ErrorCode, or null when its answer had none. */
  readonly errorCode: number | null;

  constructor(message: string, errorCode: number | null) {
    super(message);
    this.name = "PermanentSendError";
    this.errorCode = errorCode;
  }
}

/**
 * Postmark's codes for a From address it won't send from: 400 "Sender signature not
 * defined" (no verified domain or signature covers it), 401 "Sender signature not confirmed".
 * https://postmarkapp.com/developer/api/overview#error-codes
 */
const UNVERIFIED_SENDER_CODES = [400, 401];

/** Postmark refused the email because it can't send from its From address yet. */
export function isUnverifiedSender(error: unknown): boolean {
  return error instanceof PermanentSendError && error.errorCode !== null && UNVERIFIED_SENDER_CODES.includes(error.errorCode);
}

interface PostmarkError {
  ErrorCode?: number;
  Message?: string;
}

interface PostmarkProblem {
  text: string;
  errorCode: number | null;
}

async function readProblem(response: Response): Promise<PostmarkProblem> {
  try {
    const body = (await response.json()) as PostmarkError;
    const errorCode = body.ErrorCode ?? null;
    return { text: `Postmark answered ${response.status}: ${body.Message ?? "no message"} (code ${errorCode ?? "none"})`, errorCode };
  } catch {
    return { text: `Postmark answered ${response.status}`, errorCode: null };
  }
}

async function errorText(response: Response): Promise<string> {
  const problem = await readProblem(response);
  return problem.text;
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
  /** "outbound", or the stream a host names for the workspace (email/send.ts). */
  MessageStream: string;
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
    const problem = await readProblem(response);
    throw new PermanentSendError(problem.text, problem.errorCode);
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
