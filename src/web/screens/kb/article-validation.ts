import type { TFunction } from "i18next";

export const TITLE_MAX_LENGTH = 120;

export interface ArticleFields {
  title: string;
  categoryId: string;
  body: string;
}

export type FieldName = keyof ArticleFields;

/** One entry per field; null means the field is fine. */
export type FieldErrors = Record<FieldName, string | null>;

/** "draft" keeps the article private; "publish" puts it on the help centre. */
export type SaveIntent = "draft" | "publish";

/** The id of each field's control, in the order the fields appear on screen. */
export const fieldIds: Record<FieldName, string> = {
  title: "article-title",
  categoryId: "article-category",
  body: "article-body",
};

export const noErrors: FieldErrors = { title: null, categoryId: null, body: null };

/** A draft needs a title and a category. Publishing or updating also needs a body. */
export function validateField(name: FieldName, fields: ArticleFields, intent: SaveIntent, t: TFunction): string | null {
  if (name === "title" && fields.title.trim() === "") {
    return t("kb:editor.errors.titleRequired");
  }
  const mustBeComplete = intent === "publish";
  if (name === "categoryId" && fields.categoryId === "") {
    return t("kb:editor.errors.categoryRequired");
  }
  if (name === "body" && mustBeComplete && fields.body.trim() === "") {
    return t("kb:editor.errors.bodyRequired");
  }
  return null;
}

export function validateAll(fields: ArticleFields, intent: SaveIntent, t: TFunction): FieldErrors {
  return {
    title: validateField("title", fields, intent, t),
    categoryId: validateField("categoryId", fields, intent, t),
    body: validateField("body", fields, intent, t),
  };
}
