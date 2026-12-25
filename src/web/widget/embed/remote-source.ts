import type { WidgetApi } from "../widget-api";
import type { WidgetSource } from "../widget-source";
import { keepVisitorEmail, keepVisitorToken, readVisitorToken } from "../visitor-memory";

/**
 * widget.js's source: the help centre's public articles, the AI teammate's answers
 * and the contact form, through the Worker's public widget API, the real live chat, and
 * a returning visitor's conversations.
 * With spam protection on (the config says so only when the install has Turnstile's
 * keys), the contact form and a new chat pass the spam check first.
 */
export function createRemoteSource(api: WidgetApi, embedKey: string, spamProtection: boolean): WidgetSource {
  let turnstileFrameUrl: string | null = null;
  if (spamProtection) {
    turnstileFrameUrl = api.turnstileFrameUrl(embedKey);
  }
  return {
    suggestArticles: (question) => api.suggestArticles(embedKey, question),
    getArticle: (articleId) => api.getArticle(embedKey, articleId),
    answer: (question) => api.askAi({ embedKey, question }),
    sendMessage: async (form) => {
      const sent = await api.sendMessage({ ...form, embedKey, visitorToken: readVisitorToken(embedKey) });
      keepVisitorToken(embedKey, sent.visitorToken);
      keepVisitorEmail(embedKey, form.email);
    },
    turnstileFrameUrl,
    canAttachFiles: false,
    chat: { kind: "live", api, embedKey, turnstileFrameUrl },
    history: { api, embedKey, turnstileFrameUrl },
  };
}
