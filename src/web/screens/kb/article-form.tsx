import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useBlocker, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import type { ArticleStatus, KbArticle, KbCategory } from "../../../shared/types";
import { keys, useDeleteKbArticle, useSaveKbArticle } from "../../api/queries";
import { Button } from "../../components/button";
import { Select, TextInput, Textarea } from "../../components/fields";
import { PageHeader } from "../../components/layout";
import { ConfirmDialog } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { Segmented } from "../../components/toggles";
import { relativeTime } from "../../lib/format";
import { errorMessage, firstErrorField, focusField } from "../../lib/validation";
import { ArticleStatusBadge } from "./article-status-badge";
import {
  TITLE_MAX_LENGTH,
  fieldIds,
  noErrors,
  validateAll,
  validateField,
  type ArticleFields,
  type FieldErrors,
  type FieldName,
  type SaveIntent,
} from "./article-validation";
import { MarkdownPreview } from "./markdown-preview";

type BodyMode = "write" | "preview";

function fieldsFromArticle(article: KbArticle | null): ArticleFields {
  if (!article) {
    return { title: "", categoryId: "", body: "" };
  }
  return { title: article.title, categoryId: article.categoryId, body: article.body };
}

function sameFields(first: ArticleFields, second: ArticleFields): boolean {
  return first.title === second.title && first.categoryId === second.categoryId && first.body === second.body;
}

interface ArticleFormProps {
  /** The article being edited, or null when writing a new one. */
  article: KbArticle | null;
  categories: KbCategory[];
}

/** Title, category and body, with Save draft / Publish / Delete. Warns before leaving with unsaved changes. */
export function ArticleForm({ article, categories }: ArticleFormProps) {
  const { t } = useTranslation("kb");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const saveArticle = useSaveKbArticle();
  const deleteArticle = useDeleteKbArticle();

  // The last version stored on the server. Unsaved changes are measured against it.
  const [savedArticle, setSavedArticle] = useState(article);
  const [fields, setFields] = useState<ArticleFields>(() => fieldsFromArticle(article));
  const [errors, setErrors] = useState<FieldErrors>(noErrors);
  // Which rules the shown errors follow. A failed Publish makes a missing body count; Save draft does not.
  const [checkedFor, setCheckedFor] = useState<SaveIntent>("draft");
  const [bodyMode, setBodyMode] = useState<BodyMode>("write");
  const [pendingIntent, setPendingIntent] = useState<SaveIntent | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Set just before we navigate away on purpose (after the first save, after a delete) so the leave warning stays quiet.
  const leavingOnPurpose = useRef(false);
  const isDirty = !sameFields(fields, fieldsFromArticle(savedArticle));
  const blocker = useBlocker(() => isDirty && !leavingOnPurpose.current);

  const isSaving = pendingIntent !== null;
  const isPublished = savedArticle?.status === "published";

  function changeField(name: FieldName, value: string) {
    const nextFields = { ...fields, [name]: value };
    setFields(nextFields);
    // Once a problem is showing, clear it as soon as the fix is typed.
    if (errors[name] !== null) {
      setErrors({ ...errors, [name]: validateField(name, nextFields, checkedFor, t) });
    }
  }

  function checkField(name: FieldName) {
    setErrors({ ...errors, [name]: validateField(name, fields, checkedFor, t) });
  }

  function focusInvalidField(name: FieldName) {
    if (name === "body") {
      // The body field is hidden while previewing; show it first so it can take focus.
      flushSync(() => setBodyMode("write"));
    }
    focusField(fieldIds[name]);
  }

  async function save(intent: SaveIntent) {
    const foundErrors = validateAll(fields, intent, t);
    setCheckedFor(intent);
    setErrors(foundErrors);
    const firstInvalid = firstErrorField(fieldIds, foundErrors);
    if (firstInvalid) {
      focusInvalidField(firstInvalid);
      return;
    }

    const status: ArticleStatus = intent === "publish" ? "published" : "draft";
    setPendingIntent(intent);
    try {
      const saved = await saveArticle.mutateAsync({
        id: savedArticle?.id,
        categoryId: fields.categoryId,
        title: fields.title.trim(),
        body: fields.body,
        status,
      });
      finishSave(saved, intent);
    } catch {
      // The failure shows next to the buttons, read from saveArticle.error.
    } finally {
      setPendingIntent(null);
    }
  }

  function finishSave(saved: KbArticle, intent: SaveIntent) {
    const wasNew = savedArticle === null;
    showToast(t(toastKeyFor(intent, isPublished)));
    setSavedArticle(saved);
    setFields(fieldsFromArticle(saved));
    if (wasNew) {
      leavingOnPurpose.current = true;
      queryClient.setQueryData(keys.kbArticle(saved.id), saved);
      navigate(`/kb/articles/${saved.id}`, { replace: true });
    }
  }

  async function confirmDelete() {
    if (!savedArticle) {
      return;
    }
    try {
      await deleteArticle.mutateAsync(savedArticle.id);
      showToast(t("editor.deleted"));
      leavingOnPurpose.current = true;
      navigate("/kb");
    } catch {
      // The failure shows inside the dialog, read from deleteArticle.error.
    }
  }

  function closeDeleteDialog() {
    deleteArticle.reset();
    setConfirmingDelete(false);
  }

  function keepEditing() {
    if (blocker.state === "blocked") {
      blocker.reset();
    }
  }

  function leaveAnyway() {
    if (blocker.state === "blocked") {
      blocker.proceed();
    }
  }

  const categoryOptions = [{ value: "", label: t("editor.categoryPlaceholder") }];
  for (const category of categories) {
    categoryOptions.push({ value: category.id, label: category.name });
  }

  const bodyModeOptions: Array<{ value: BodyMode; label: string }> = [
    { value: "write", label: t("editor.write") },
    { value: "preview", label: t("editor.preview") },
  ];

  const isWriting = bodyMode === "write";
  const description = savedArticle ? t("editor.meta", { time: relativeTime(savedArticle.updatedAt, t), author: savedArticle.authorName }) : undefined;

  return (
    <>
      <PageHeader
        title={savedArticle ? t("editor.editTitle") : t("editor.newTitle")}
        description={description}
        actions={savedArticle ? <ArticleStatusBadge status={savedArticle.status} /> : null}
      />
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          // Enter in the title field saves a draft, never publishes by accident.
          event.preventDefault();
          void save("draft");
        }}
      >
        <TextInput
          id={fieldIds.title}
          label={t("editor.titleLabel")}
          placeholder={t("editor.titlePlaceholder")}
          required
          maxLength={TITLE_MAX_LENGTH}
          value={fields.title}
          error={errors.title}
          onChange={(event) => changeField("title", event.target.value)}
          onBlur={() => checkField("title")}
        />
        <Select
          id={fieldIds.categoryId}
          label={t("editor.categoryLabel")}
          required
          options={categoryOptions}
          value={fields.categoryId}
          error={errors.categoryId}
          onChange={(event) => changeField("categoryId", event.target.value)}
          onBlur={() => checkField("categoryId")}
        />
        <div className="flex flex-col gap-1.5">
          <Textarea
            id={fieldIds.body}
            label={t("editor.bodyLabel")}
            labelAside={<Segmented value={bodyMode} onChange={setBodyMode} options={bodyModeOptions} label={t("editor.bodyMode")} />}
            required
            hidden={!isWriting}
            rows={16}
            placeholder={t("editor.bodyPlaceholder")}
            hint={isWriting ? t("editor.bodyHint") : undefined}
            value={fields.body}
            error={errors.body}
            onChange={(event) => changeField("body", event.target.value)}
            onBlur={() => checkField("body")}
          />
          {isWriting ? null : <MarkdownPreview source={fields.body} label={t("editor.previewLabel")} emptyText={t("editor.previewEmpty")} />}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          {savedArticle ? (
            <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirmingDelete(true)} disabled={isSaving}>
              {t("editor.delete")}
            </Button>
          ) : null}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {saveArticle.isError ? <InlineMessage tone="error">{errorMessage(saveArticle.error, t("editor.saveFailed"))}</InlineMessage> : null}
            {isDirty && !saveArticle.isError ? <span className="text-[13px] text-muted">{t("editor.unsaved")}</span> : null}
            <Button onClick={() => void save("draft")} loading={pendingIntent === "draft"} disabled={isSaving}>
              {t("editor.saveDraft")}
            </Button>
            <Button variant="primary" onClick={() => void save("publish")} loading={pendingIntent === "publish"} disabled={isSaving}>
              {isPublished ? t("editor.update") : t("editor.publish")}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmingDelete}
        onClose={closeDeleteDialog}
        onConfirm={() => void confirmDelete()}
        title={t("editor.deleteTitle")}
        body={t("editor.deleteBody", { title: savedArticle?.title ?? "" })}
        confirmLabel={t("editor.deleteConfirm")}
        danger
        loading={deleteArticle.isPending}
        error={deleteArticle.isError ? errorMessage(deleteArticle.error, t("editor.deleteFailed")) : null}
      />
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onClose={keepEditing}
        onConfirm={leaveAnyway}
        title={t("editor.leaveTitle")}
        body={t("editor.leaveBody")}
        confirmLabel={t("editor.leaveConfirm")}
        danger
      />
    </>
  );
}

function toastKeyFor(intent: SaveIntent, wasPublished: boolean): string {
  if (intent === "draft") {
    return "editor.draftSaved";
  }
  if (wasPublished) {
    return "editor.updated";
  }
  return "editor.published";
}
