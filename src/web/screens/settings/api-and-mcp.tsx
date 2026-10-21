import { useTranslation } from "react-i18next";
import { ApiKeysPanel } from "./api-keys";
import { McpConnectionsPanel, McpConnectPanel } from "./mcp-connect";
import { SectionPage } from "../../components/section-layout";

export function ApiAndMcpSettings() {
  const { t } = useTranslation("settings");
  return (
    <SectionPage title={t("nav.apiAndMcp")} description={t("api.description")}>
      <McpConnectPanel />
      <McpConnectionsPanel />
      <ApiKeysPanel />
    </SectionPage>
  );
}
