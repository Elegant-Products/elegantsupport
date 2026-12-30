import { DurableObject } from "cloudflare:workers";
import type { Id, LiveEvent, PresenceActivity, TicketPresence, WidgetChatEvent } from "../../shared/types";
import { PING, PONG, sseMessage, SSE_EVENTS } from "./frames";

/**
 * Realtime for one workspace (one object per workspace id): live events, ticket
 * presence and the website widget's open chats.
 *
 * Browsers never connect here. The Worker opens a WebSocket to this object for each
 * browser's event stream and relays what arrives as Server-Sent Events
 * (realtime/event-stream.ts). The sockets use the hibernation API
 * (ctx.acceptWebSocket), so between events the object leaves memory while every
 * stream stays open; the Worker's keep-alive pings are answered by the runtime
 * (setWebSocketAutoResponse) without waking it.
 *
 * What it keeps, in its own SQLite storage (never D1):
 * - events: the newest live events, numbered, so a browser that reconnects with
 *   Last-Event-ID gets what it missed. Older than that, it is told to resync.
 * - presence: who is viewing or replying on which ticket. Changes often and matters
 *   only while someone is connected, so it never touches D1.
 */

/** How many recent events are kept for replay. */
const REPLAY_LIMIT = 500;

/** Who is on the other end of a socket, kept on the socket so it survives hibernation. */
type Connection = { kind: "agent"; agentId: Id } | { kind: "chat"; ticketId: Id; streamId: string };

interface EventRow extends Record<string, SqlStorageValue> {
  seq: number;
  payload: string;
}

interface PresenceRow extends Record<string, SqlStorageValue> {
  agent_id: string;
  agent_name: string;
  ticket_id: string;
  activity: string;
}

/** Every dashboard's socket carries this tag, and its agent's own. */
const EVERY_AGENT_TAG = "agents";

function agentTag(agentId: Id): string {
  return `agent:${agentId}`;
}

function chatTag(ticketId: Id): string {
  return `chat:${ticketId}`;
}

/** The WebSocket close code sent when the workspace is deleted: 4000–4999 are free for applications. */
const WORKSPACE_DELETED_CLOSE_CODE = 4004;

export class WorkspaceRealtime extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS presence (
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        ticket_id TEXT NOT NULL,
        activity TEXT NOT NULL,
        PRIMARY KEY (agent_id, ticket_id)
      );`);
  }

  // ---------- Connecting ----------

  /**
   * A new stream from the Worker: /agent?agentId=…&after=… for a dashboard, or
   * /chat?ticketId=…&streamId=… for the widget's open chat. Only the Worker can reach this
   * object, and it has already checked who is asking.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const connection = connectionFrom(url);
    if (!connection || request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket for /agent or /chat.", { status: 400 });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, this.tagsFor(connection));
    server.serializeAttachment(connection);
    if (connection.kind === "agent") {
      this.greetAgent(server, connection.agentId, url.searchParams.get("after"));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private tagsFor(connection: Connection): string[] {
    if (connection.kind === "agent") {
      return [EVERY_AGENT_TAG, agentTag(connection.agentId)];
    }
    return [chatTag(connection.ticketId)];
  }

  /** The newest event number, so the browser's next reconnect replays from here; then whatever it missed, and who is where. */
  private greetAgent(socket: WebSocket, agentId: Id, after: string | null): void {
    socket.send(sseMessage(SSE_EVENTS.ready, {}, this.newestSeq()));
    if (after !== null) {
      this.replay(socket, agentId, Number(after));
    }
    socket.send(sseMessage(SSE_EVENTS.presence, this.presenceFor(agentId)));
  }

  private newestSeq(): number {
    const row = this.ctx.storage.sql.exec<{ newest: number | null }>("SELECT MAX(seq) AS newest FROM events").one();
    return row.newest ?? 0;
  }

  private oldestSeq(): number | null {
    const row = this.ctx.storage.sql.exec<{ oldest: number | null }>("SELECT MIN(seq) AS oldest FROM events").one();
    return row.oldest;
  }

  /** Sends the events after `after` that this agent may see. If some were already dropped, the browser fetches everything instead. */
  private replay(socket: WebSocket, agentId: Id, after: number): void {
    const newest = this.newestSeq();
    if (!Number.isInteger(after) || after >= newest) {
      return;
    }
    const oldest = this.oldestSeq();
    if (oldest === null || after < oldest - 1) {
      socket.send(sseMessage(SSE_EVENTS.live, { type: "resync" } satisfies LiveEvent, newest));
      return;
    }
    const rows = this.ctx.storage.sql.exec<EventRow>(
      "SELECT seq, payload FROM events WHERE seq > ? AND (agent_id IS NULL OR agent_id = ?) ORDER BY seq",
      after,
      agentId,
    );
    for (const row of rows) {
      socket.send(sseMessage(SSE_EVENTS.live, JSON.parse(row.payload), row.seq));
    }
  }

  // ---------- Deleting the workspace ----------

  /**
   * Closes every open dashboard and live chat and deletes everything this object stored,
   * for a workspace that was deleted (the cloud's Delete workspace).
   */
  async forgetWorkspace(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      socket.close(WORKSPACE_DELETED_CLOSE_CODE, "This workspace was deleted.");
    }
    await this.ctx.storage.deleteAll();
  }

  // ---------- Live events ----------

  /** Stores the event for replay and sends it to every dashboard, or only to one agent's. Chats about the ticket hear that it changed. */
  publish(event: LiveEvent, onlyAgentId: Id | null): void {
    const seq = this.store(event, onlyAgentId);
    const message = sseMessage(SSE_EVENTS.live, event, seq);
    for (const socket of this.agentSockets(onlyAgentId)) {
      socket.send(message);
    }
    if (event.type === "ticket_changed") {
      this.tellChat(event.ticketId, { type: "changed" });
    }
  }

  /** Sends the event to one agent's dashboards without storing it: it is about another workspace, whose content isn't kept here. */
  publishUnstored(event: LiveEvent, agentId: Id): void {
    const message = sseMessage(SSE_EVENTS.live, event);
    for (const socket of this.agentSockets(agentId)) {
      socket.send(message);
    }
  }

  private store(event: LiveEvent, onlyAgentId: Id | null): number {
    const row = this.ctx.storage.sql
      .exec<{ seq: number }>("INSERT INTO events (agent_id, payload) VALUES (?, ?) RETURNING seq", onlyAgentId, JSON.stringify(event))
      .one();
    this.ctx.storage.sql.exec("DELETE FROM events WHERE seq <= ?", row.seq - REPLAY_LIMIT);
    return row.seq;
  }

  /** Every dashboard's socket, or one agent's (they may have several tabs open). */
  private agentSockets(onlyAgentId: Id | null): WebSocket[] {
    if (onlyAgentId !== null) {
      return this.ctx.getWebSockets(agentTag(onlyAgentId));
    }
    return this.ctx.getWebSockets(EVERY_AGENT_TAG);
  }

  private tellChat(ticketId: Id, event: WidgetChatEvent): void {
    const message = sseMessage(SSE_EVENTS.chat, event);
    for (const socket of this.ctx.getWebSockets(chatTag(ticketId))) {
      socket.send(message);
    }
  }

  /** The customer has this chat open on some page of the website. */
  isChatOpen(ticketId: Id): boolean {
    return this.ctx.getWebSockets(chatTag(ticketId)).length > 0;
  }

  /**
   * The customer has this chat open in another stream than `streamId`: the next page of the
   * website, or a second tab. The stream that just closed may still be in the list.
   */
  isChatOpenElsewhere(ticketId: Id, streamId: string): boolean {
    for (const socket of this.ctx.getWebSockets(chatTag(ticketId))) {
      const connection = socket.deserializeAttachment() as Connection;
      if (connection.kind === "chat" && connection.streamId !== streamId) {
        return true;
      }
    }
    return false;
  }

  // ---------- Presence ----------

  /**
   * An agent opened a ticket, started or stopped replying, or left it (activity null).
   * Only an agent with a dashboard connected can be on a ticket: that's what clears
   * their presence when they go. The dashboard reports again each time it connects.
   */
  reportPresence(agentId: Id, agentName: string, ticketId: Id, activity: PresenceActivity | null): void {
    const connected = this.ctx.getWebSockets(agentTag(agentId)).length > 0;
    if (activity !== null && !connected) {
      return;
    }
    const replyingBefore = this.replyingOn(ticketId);
    if (activity === null) {
      this.ctx.storage.sql.exec("DELETE FROM presence WHERE agent_id = ? AND ticket_id = ?", agentId, ticketId);
    } else {
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO presence (agent_id, agent_name, ticket_id, activity) VALUES (?, ?, ?, ?)",
        agentId,
        agentName,
        ticketId,
        activity,
      );
    }
    this.sendPresenceToEveryone();
    this.tellChatWhoIsTyping(ticketId, replyingBefore);
  }

  private presenceRows(): PresenceRow[] {
    return this.ctx.storage.sql.exec<PresenceRow>("SELECT agent_id, agent_name, ticket_id, activity FROM presence ORDER BY rowid").toArray();
  }

  /** Everyone's presence but the agent's own. */
  private presenceFor(agentId: Id): TicketPresence[] {
    const presence: TicketPresence[] = [];
    for (const row of this.presenceRows()) {
      if (row.agent_id !== agentId) {
        presence.push({ ticketId: row.ticket_id, agentId: row.agent_id, agentName: row.agent_name, activity: row.activity as PresenceActivity });
      }
    }
    return presence;
  }

  private sendPresenceToEveryone(): void {
    for (const socket of this.agentSockets(null)) {
      const connection = socket.deserializeAttachment() as Connection;
      if (connection.kind === "agent") {
        socket.send(sseMessage(SSE_EVENTS.presence, this.presenceFor(connection.agentId)));
      }
    }
  }

  /** The name of a teammate replying on the ticket, or null. */
  private replyingOn(ticketId: Id): string | null {
    for (const row of this.presenceRows()) {
      if (row.ticket_id === ticketId && row.activity === "replying") {
        return row.agent_name;
      }
    }
    return null;
  }

  /** The widget shows "Sara is typing" while a teammate writes a reply on its chat. */
  private tellChatWhoIsTyping(ticketId: Id, replyingBefore: string | null): void {
    const replyingNow = this.replyingOn(ticketId);
    if (replyingNow !== replyingBefore) {
      this.tellChat(ticketId, { type: "agent_typing", agentName: replyingNow });
    }
  }

  // ---------- Disconnecting ----------

  /** When an agent's last dashboard closes, they're no longer on any ticket. */
  webSocketClose(socket: WebSocket): void {
    const connection = socket.deserializeAttachment() as Connection;
    if (connection.kind !== "agent") {
      return;
    }
    const stillConnected = this.ctx.getWebSockets(agentTag(connection.agentId)).some((other) => other !== socket);
    if (stillConnected) {
      return;
    }
    const ticketIds = this.ticketsOf(connection.agentId);
    if (ticketIds.length === 0) {
      return;
    }
    for (const ticketId of ticketIds) {
      this.reportPresence(connection.agentId, "", ticketId, null);
    }
  }

  private ticketsOf(agentId: Id): Id[] {
    const rows = this.ctx.storage.sql.exec<{ ticket_id: string }>("SELECT ticket_id FROM presence WHERE agent_id = ?", agentId).toArray();
    return rows.map((row) => row.ticket_id);
  }
}

function connectionFrom(url: URL): Connection | null {
  const agentId = url.searchParams.get("agentId");
  if (url.pathname === "/agent" && agentId) {
    return { kind: "agent", agentId };
  }
  const ticketId = url.searchParams.get("ticketId");
  const streamId = url.searchParams.get("streamId");
  if (url.pathname === "/chat" && ticketId && streamId) {
    return { kind: "chat", ticketId, streamId };
  }
  return null;
}
