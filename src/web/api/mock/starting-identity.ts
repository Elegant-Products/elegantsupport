import { exampleIdentity, type StartingIdentity } from "../demo-identity";

/**
 * The mock's starting identity: the signed-in agent and the workspace the
 * example data is built around. The fixtures read it once, when they're built,
 * so every screen shows it from the first render.
 *
 * It's the demo's own (exampleIdentity) unless the dashboard sets another
 * before it loads the mock: api/index.ts does, for a personal demo link
 * (api/demo-lookup.ts). The seed script builds its rows from the same
 * fixtures and never sets one.
 */

let identity: StartingIdentity = exampleIdentity;

/** Only before the mock is imported: the fixtures read the identity once, as they're built. */
export function setStartingIdentity(chosen: StartingIdentity): void {
  identity = chosen;
}

export function readStartingIdentity(): StartingIdentity {
  return identity;
}
