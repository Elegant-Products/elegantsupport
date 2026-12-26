import { z } from "zod";
import type { Permission } from "../../../shared/types";
import type { Db } from "../../db/client";
import type { SignedInMember } from "../../env";

/**
 * One MCP tool: what tools/list shows an agent, and what tools/call runs. Its input is a
 * zod schema, which both checks the arguments and becomes the JSON Schema the agent sees,
 * so the two can't drift. A tool calls the same domain function as the REST route it
 * mirrors, with the caller as the member, so the same workspace scoping and rules apply.
 */

export interface ToolContext {
  env: Env;
  db: Db;
  /** Who is calling: the agent an OAuth connection or API key acts as, in the workspace this call works in. */
  member: SignedInMember;
  /** Everyone the caller may act as, one per workspace. Only list_workspaces needs it. */
  members: SignedInMember[];
  now: Date;
}

export interface McpTool {
  name: string;
  title: string;
  /**
   * What the tool does, takes and returns, and nothing else: no advice on how to behave and
   * no other tool's name. We confirm that to Claude's directory, so advice goes in the server's
   * instructions (HOW_TO_WORK in protocol.ts). The same goes for its input's descriptions.
   */
  description: string;
  input: z.ZodObject;
  /** True for tools that only read. */
  readOnly: boolean;
  /** True when a call can overwrite, remove or send something the agent can't take back. False for reading, and for only adding. */
  destructive: boolean;
  /** True when a call can reach customers or the public: an email, a chat, the widget or the help centre. */
  openWorld: boolean;
  /** What the caller's role must allow, the same as the matching REST route; null when every member may. */
  permission: Permission | null;
  /** True for a tool about the connection itself, which takes no workspaceId when the caller reaches several workspaces. */
  outsideWorkspaces?: boolean;
  /** Runs with arguments already checked against `input`. Returns an object, shown to the agent as JSON. */
  run(context: ToolContext, args: unknown): Promise<object>;
}

interface ToolDefinition<Input extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: Input;
  readOnly: boolean;
  destructive: boolean;
  openWorld: boolean;
  permission: Permission | null;
  outsideWorkspaces?: boolean;
  run(context: ToolContext, input: z.output<Input>): Promise<object>;
}

/** A tool whose run() gets its input typed from its schema. The protocol parses the arguments before calling it. */
export function defineTool<Input extends z.ZodObject>(definition: ToolDefinition<Input>): McpTool {
  return {
    ...definition,
    run: (context, args) => definition.run(context, args as z.output<Input>),
  };
}

/** Lists are cut to this many, newest or most relevant first, so an answer stays readable. */
export const MAX_LISTED = 50;
