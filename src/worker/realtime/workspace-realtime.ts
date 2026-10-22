import { DurableObject } from "cloudflare:workers";

/**
 * Realtime for one workspace: live events, ticket presence and live chat, over the
 * Durable Objects WebSocket hibernation API, relayed to the dashboard as SSE (see the
 * plan's Realtime decision). Not built yet; the binding (REALTIME) and the class exist
 * so the realtime work only fills this file in.
 */
export class WorkspaceRealtime extends DurableObject<Env> {
  async fetch(): Promise<Response> {
    return new Response("Realtime isn't built yet.", { status: 501 });
  }
}
