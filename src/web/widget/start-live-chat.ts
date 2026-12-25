import type { ChatOpening } from "./chat-conversation";
import { keepVisitorDetails, readVisitorToken } from "./visitor-memory";
import type { LiveWidget, WidgetContactForm } from "./widget-source";

/** Sends the form as a new chat, and remembers who the visitor is for the next one. */
export async function startLiveChat(live: LiveWidget, form: WidgetContactForm): Promise<ChatOpening> {
  const { api, embedKey } = live;
  const { token, chat, visitorToken } = await api.startChat({ ...form, embedKey, visitorToken: readVisitorToken(embedKey) });
  keepVisitorDetails(embedKey, { token: visitorToken, name: form.name, email: form.email });
  return { kind: "live", live, chat: { token, chat } };
}
