import { useTranslation } from "react-i18next";
import { ApiKeysPanel } from "./api-keys";
import { McpConnectionsPanel, McpConnectPanel } from "./mcp-connect";
import { SettingsPage } from "./settings-parts";

export function ApiAndMcpSettings() {
  const { t } = useTranslation("settings");
  return (
    <SettingsPage title={t("nav.apiAndMcp")} description={t("api.description")}>
      <McpConnectPanel />
      <McpConnectionsPanel />
      <ApiKeysPanel />
    </SettingsPage>
  );
}
