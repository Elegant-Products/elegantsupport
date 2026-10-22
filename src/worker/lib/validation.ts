import { validator } from "hono/validator";
import type { z } from "zod";
import { RequestError } from "./errors";

/**
 * Request validation: a zod schema per body or query, checked by Hono's own validator,
 * so a route reads typed input with c.req.valid("json") or c.req.valid("query").
 *
 * The dashboard checks its forms before it sends them, so a request that fails here is
 * a bug or a hand-made call. The message names the first field that's wrong.
 */

function describeProblem(error: z.ZodError): string {
  const issue = error.issues[0];
  const field = issue.path.join(".");
  if (field === "") {
    return `That request wasn't valid: ${issue.message}.`;
  }
  return `That request wasn't valid: ${field}: ${issue.message}.`;
}

function parseWith<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new RequestError(400, describeProblem(result.error));
  }
  return result.data;
}

export function jsonBody<Schema extends z.ZodType>(schema: Schema) {
  return validator("json", (value) => parseWith(schema, value));
}

export function queryParams<Schema extends z.ZodType>(schema: Schema) {
  return validator("query", (value) => parseWith(schema, value));
}
