import type { LiveChat } from "./types";

/**
 * Email signatures: the variables an agent can put in theirs, how they are
 * filled in, and which replies carry it. The composer's preview and the
 * server that sends the email share these, so what the agent sees under the
 * reply box is what the customer gets.
 */

export type SignatureVariable = "agent.name" | "agent.firstName" | "agent.jobTitle" | "workspace.name";

/** In the order the editor's Insert variable menu lists them. */
export const SIGNATURE_VARIABLES: SignatureVariable[] = ["agent.name", "agent.firstName", "agent.jobTitle", "workspace.name"];

/** What the variables are filled in from. */
export interface SignatureSource {
  agentName: string;
  jobTitle: string;
  workspaceName: string;
}

/** Characters that would change the Markdown's formatting if a name contained them. */
const MARKDOWN_CHARACTERS = /[\\`*_[\]<>#~]/g;

function escapeMarkdown(text: string): string {
  return text.replace(MARKDOWN_CHARACTERS, (character) => `\\${character}`);
}

function isSignatureVariable(name: string): name is SignatureVariable {
  return SIGNATURE_VARIABLES.includes(name as SignatureVariable);
}

function valueOf(variable: SignatureVariable, source: SignatureSource): string {
  if (variable === "agent.name") {
    return source.agentName;
  }
  if (variable === "agent.firstName") {
    const words = source.agentName.trim().split(/\s+/);
    return words[0];
  }
  if (variable === "agent.jobTitle") {
    return source.jobTitle;
  }
  return source.workspaceName;
}

/** The signature (Markdown) with each {variable} filled in. A {name} that isn't a variable stays as written. */
export function fillSignature(signature: string, source: SignatureSource): string {
  return signature.replace(/\{([a-zA-Z.]+)\}/g, (token: string, name: string) => {
    if (!isSignatureVariable(name)) {
      return token;
    }
    return escapeMarkdown(valueOf(name, source));
  });
}

/**
 * A reply goes to the customer by email unless they are in the live chat to read it
 * there; once they leave the website or the chat ends, replies go by email. Only email
 * replies carry the signature, and internal notes never do.
 */
export function replyGoesByEmail(chat: LiveChat | null): boolean {
  if (chat === null || chat.status === "ended") {
    return true;
  }
  return !chat.customerOnline;
}
