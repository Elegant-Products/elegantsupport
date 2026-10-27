import type { DataExport } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Export data: the workspace's exports, starting one, and where a finished one downloads from. */

/** Where the browser downloads a finished export's archive: the Worker, after it checks the session. */
export function dataExportUrl(dataExport: DataExport): string {
  return `/api/exports/${encodeURIComponent(dataExport.id)}/download`;
}

export const dataExportApi: Pick<ApiClient, "listDataExports" | "startDataExport"> = {
  listDataExports: () => requestJson<DataExport[]>("GET", "/exports"),
  startDataExport: () => requestJson<DataExport>("POST", "/exports"),
};
