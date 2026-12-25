import type { Context } from "hono";
import type { WidgetCaller } from "../domain/widget-access";
import { requestOrigin } from "./app-url";

/** Who is calling the widget's public API with this embed key, from the request's headers. */
export function widgetCaller(context: Context, embedKey: string): WidgetCaller {
  return { embedKey, origin: context.req.header("Origin"), appOrigin: requestOrigin(context), ip: context.req.header("CF-Connecting-IP") };
}
