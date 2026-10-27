import { exampleIdentity, type StartingIdentity } from "../demo-identity";

/**
 * The mock's starting identity: the signed-in agent and the workspace the
 * example data is built around. The fixtures read it when they're built.
 */
export const startingIdentity: StartingIdentity = exampleIdentity;
