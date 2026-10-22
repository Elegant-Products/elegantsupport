import type { Id, Role, Workspace } from "../shared/types";
import type { Db } from "./db/client";

/**
 * What every route can read from the Hono context. `Env` (the bindings in
 * wrangler.jsonc) is generated into worker-configuration.d.ts by `npm run cf:typegen`.
 */

/** The signed-in agent, the workspace they're working in, and their role there. Set by requireMember. */
export interface SignedInMember {
  agent: { id: Id; userId: Id; name: string; email: string };
  workspace: Workspace;
  role: Role;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    db: Db;
    member: SignedInMember;
    /** How the request proved who it is: the dashboard's session cookie, or an API key (auth/api-key-auth.ts). */
    signedInWith: "session" | "apiKey";
  };
}
