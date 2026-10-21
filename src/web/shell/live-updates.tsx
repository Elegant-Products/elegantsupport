import { useTranslation } from "react-i18next";
import { useLiveEvents } from "../api/queries";
import { useToast } from "../components/toast";

/** Keeps the inbox current as things happen, and says when a new chat arrives. */
export function LiveUpdates() {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();

  useLiveEvents((event) => {
    if (event.type === "chat_arrived") {
      showToast(t("chat.arrived", { name: event.customerName }), "info");
    }
  });

  return null;
}
