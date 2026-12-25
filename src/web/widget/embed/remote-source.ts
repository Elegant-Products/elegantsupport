import type { WidgetApi } from "../widget-api";
import type { LiveWidget, WidgetSource } from "../widget-source";
import { startLiveChat } from "../start-live-chat";
import { keepVisitorDetails, readVisitorToken } from "../visitor-memory";

/**
 * widget.js's source: the help centre's public articles, the AI teammate's answers
 * and the form, through the Worker's public widget API, the real live chat, and
 * a returning visitor's conversations.
 * With spam protection on (the config says so only when the install has Turnstile's
 * keys), the form passes the spam check first.
 */
export function createRemoteSource(api: WidgetApi, embedKey: string, spamProtection: boolean, supportEmail: string | null): WidgetSource {
  let turnstileFrameUrl: string | null = null;
  if (spamProtection) {
    turnstileFrameUrl = api.turnstileFrameUrl(embedKey);
  }
  const live: LiveWidget = { api, embedKey, turnstileFrameUrl };
  return {
    listCollections: () => api.listCollections(embedKey),
    suggestArticles: (question) => api.suggestArticles(embedKey, question),
    getArticle: (articleId) => api.getArticle(embedKey, articleId),
    answer: (question) => api.askAi({ embedKey, question }),
    startChat: (form) => startLiveChat(live, form),
    sendMessage: async (form) => {
      const sent = await api.sendMessage({ ...form, embedKey, visitorToken: readVisitorToken(embedKey) });
      keepVisitorDetails(embedKey, { token: sent.visitorToken, name: form.name, email: form.email });
    },
    turnstileFrameUrl,
    supportEmail,
    history: live,
  };
}
