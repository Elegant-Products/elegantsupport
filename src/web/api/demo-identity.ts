/**
 * Who is signed in to the demo, and to which workspace. The mock's example data
 * (mock/fixtures.ts) and the seed built from it read these names from
 * mock/starting-identity.ts, so they are written in one place.
 */
export interface StartingIdentity {
  /** The signed-in agent's name. */
  agentName: string;
  /** The signed-in agent's email, which the demo's sign-in accepts. */
  agentEmail: string;
  workspaceName: string;
}

/** The demo's own identity: Asad, signed in to the example workspace, Lumen Plugins. */
export const exampleIdentity: StartingIdentity = {
  agentName: "Asad",
  agentEmail: "hello@elegantsupport.ai",
  workspaceName: "Lumen Plugins",
};
