import { addressWithoutDemoToken, demoTokenFrom, demoVisitorFrom, exampleIdentity, identityForVisitor, type StartingIdentity } from "./demo-identity";

/**
 * Who the mock starts signed in as. Opened from a personal demo link
 * (?demo=<token>), the demo asks elegantsupport.ai who the link is for and
 * starts with that person signed in to their company's workspace. The token
 * leaves the address at once, so it isn't shared or bookmarked with it.
 *
 * When the lookup fails, is slow or doesn't know the token, the demo starts as
 * itself: a demo link never blocks the demo. Only the mock uses this
 * (api/index.ts), so a build for the Worker never looks up a token.
 */

/** A slow lookup never holds the demo back for longer than this. */
const LOOKUP_TIMEOUT_MS = 3000;

/** Where a token is looked up: elegantsupport.ai, unless VITE_DEMO_LOOKUP_URL points elsewhere (local development). */
function lookupUrl(token: string): string {
  const base = import.meta.env.VITE_DEMO_LOOKUP_URL ?? "https://elegantsupport.ai/api/demo/";
  return `${base}${encodeURIComponent(token)}`;
}

async function lookUpVisitor(token: string): Promise<StartingIdentity> {
  try {
    const response = await fetch(lookupUrl(token), { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
    if (!response.ok) {
      return exampleIdentity;
    }
    const visitor = demoVisitorFrom(await response.json());
    if (visitor === null) {
      return exampleIdentity;
    }
    return identityForVisitor(visitor);
  } catch {
    return exampleIdentity;
  }
}

function removeTokenFromAddress(): void {
  window.history.replaceState(window.history.state, "", addressWithoutDemoToken(window.location.href));
}

export async function chooseStartingIdentity(): Promise<StartingIdentity> {
  const token = demoTokenFrom(window.location.search);
  if (token === null) {
    return exampleIdentity;
  }
  removeTokenFromAddress();
  return lookUpVisitor(token);
}
