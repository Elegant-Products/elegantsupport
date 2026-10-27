import type { ApiClient } from "../client";
import { accountApi } from "./account";
import { dataExportApi } from "./data-export";
import { developersApi } from "./developers";
import { emailApi } from "./email";
import { filesApi } from "./files";
import { inboxApi } from "./inbox";
import { knowledgeBaseApi } from "./knowledge-base";
import { liveApi } from "./live";
import { peopleApi } from "./people";
import { settingsApi } from "./settings";
import { storesApi } from "./stores";
import { trashApi } from "./trash";
import { workspaceApi } from "./workspace";

/**
 * ApiClient against the Worker's /api. One file per area; a call the server doesn't
 * answer yet fails with a 501 (not-built.ts) until its area is built. If a method is
 * missing from every area, this stops type-checking.
 */
export function createHttpApi(): ApiClient {
  return {
    ...workspaceApi,
    ...peopleApi,
    ...accountApi,
    ...inboxApi,
    ...liveApi,
    ...filesApi,
    ...emailApi,
    ...knowledgeBaseApi,
    ...settingsApi,
    ...storesApi,
    ...developersApi,
    ...trashApi,
    ...dataExportApi,
  };
}
