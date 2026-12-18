/**
 * Who is signed in to the demo, and to which workspace. The mock's example data
 * (mock/fixtures.ts) and the seed built from it read these names from
 * mock/starting-identity.ts, so they are written in one place.
 *
 * A personal demo link, like /inbox/unassigned?demo=AbC123, names someone else:
 * elegantsupport.ai looks the token up, and the demo starts with that person
 * signed in to their company's workspace (demo-lookup.ts).
 */
export interface StartingIdentity {
  /** The signed-in agent's name. */
  agentName: string;
  /** The signed-in agent's email, which the demo's sign-in accepts. */
  agentEmail: string;
  workspaceName: string;
}

/** The demo's own identity: Asad, signed in to the example workspace, Assistant for Basecamp. */
export const exampleIdentity: StartingIdentity = {
  agentName: "Asad",
  agentEmail: "hello@elegantsupport.ai",
  workspaceName: "Assistant for Basecamp",
};

/** Who a personal demo link is for, as elegantsupport.ai's lookup answers: GET /api/demo/<token>. */
export interface DemoVisitor {
  name: string;
  company: string;
}

/** The address parameter that carries a personal demo link's token. */
const DEMO_PARAM = "demo";

/** "?demo=AbC123" → "AbC123". Null when the address has no token. */
export function demoTokenFrom(search: string): string | null {
  const token = new URLSearchParams(search).get(DEMO_PARAM)?.trim();
  if (!token) {
    return null;
  }
  return token;
}

/** The same address without its demo token, so it can't be shared or bookmarked with it. Other parameters stay. */
export function addressWithoutDemoToken(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(DEMO_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

function filledText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  return trimmed;
}

/** The lookup's answer when it names a person and a company; null for anything else. */
export function demoVisitorFrom(body: unknown): DemoVisitor | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const answer = body as Record<string, unknown>;
  const name = filledText(answer.name);
  const company = filledText(answer.company);
  if (name === null || company === null) {
    return null;
  }
  return { name, company };
}

/** The visitor signed in to their company's workspace. The demo's email stays, so its sign-in still works. */
export function identityForVisitor(visitor: DemoVisitor): StartingIdentity {
  return {
    agentName: visitor.name,
    agentEmail: exampleIdentity.agentEmail,
    workspaceName: visitor.company,
  };
}
