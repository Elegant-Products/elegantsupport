import type { WidgetApi } from "../widget-api";
import type { WidgetSource } from "../widget-source";

/**
 * widget.js's source: the help centre's public articles and the contact form,
 * through the Worker's public widget API, and the real live chat.
 */
export function createRemoteSource(api: WidgetApi, embedKey: string): WidgetSource {
  return {
    suggestArticles: (question) => api.suggestArticles(embedKey, question),
    getArticle: (articleId) => api.getArticle(embedKey, articleId),
    // The AI teammate's widget endpoint isn't built yet, so asking opens the contact
    // form. When it is, call it here and the answer step shows what it returns.
    answer: null,
    sendMessage: (form) => api.sendMessage({ ...form, embedKey }),
    canAttachFiles: false,
    chat: { kind: "live", api, embedKey },
  };
}
