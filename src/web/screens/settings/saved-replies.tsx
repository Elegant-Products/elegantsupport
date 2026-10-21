import { useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import type { SavedReply } from "../../../shared/types";
import { useDeleteSavedReply, useSavedReplies } from "../../api/queries";
import { Button, IconButton } from "../../components/button";
import { EmptyCard, LoadingCard, RowList } from "../../components/layout";
import { ConfirmDialog } from "../../components/modal";
import { SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { SavedReplyModal } from "./saved-reply-modal";
import { SectionPage } from "../../components/section-layout";

/** The text of a saved reply up to the first line break. */
function firstLine(body: string): string {
  return body.split("\n")[0];
}

export function SavedReplySettings() {
  const { t } = useTranslation("settings");
  const savedReplies = useSavedReplies();
  const [modalOpen, setModalOpen] = useState(false);
  const [replyToEdit, setReplyToEdit] = useState<SavedReply | null>(null);
  const [replyToDelete, setReplyToDelete] = useState<SavedReply | null>(null);

  function openNewReply() {
    setReplyToEdit(null);
    setModalOpen(true);
  }

  useOpenOnNewParam(openNewReply);

  function openEditReply(reply: SavedReply) {
    setReplyToEdit(reply);
    setModalOpen(true);
  }

  const newButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={openNewReply}>
      {t("savedReplies.new")}
    </Button>
  );

  return (
    <SectionPage title={t("nav.savedReplies")} description={t("savedReplies.description")} actions={newButton}>
      {savedReplies.isPending ? <LoadingCard rows={4} /> : null}
      {savedReplies.isError ? (
        <SectionError what={t("savedReplies.what")} onRetry={() => void savedReplies.refetch()} retrying={savedReplies.isFetching} />
      ) : null}
      {savedReplies.data?.length === 0 ? (
        <EmptyCard
          icon={<MessageSquareText className="size-5" aria-hidden="true" />}
          title={t("savedReplies.empty.title")}
          body={t("savedReplies.empty.body")}
          action={
            <Button variant="primary" onClick={openNewReply}>
              {t("savedReplies.empty.action")}
            </Button>
          }
        />
      ) : null}
      {savedReplies.data && savedReplies.data.length > 0 ? (
        <SavedReplyList replies={savedReplies.data} onEdit={openEditReply} onDelete={setReplyToDelete} />
      ) : null}
      {modalOpen ? <SavedReplyModal reply={replyToEdit} onClose={() => setModalOpen(false)} /> : null}
      {replyToDelete ? <DeleteSavedReplyDialog reply={replyToDelete} onClose={() => setReplyToDelete(null)} /> : null}
    </SectionPage>
  );
}

function SavedReplyList({ replies, onEdit, onDelete }: { replies: SavedReply[]; onEdit: (reply: SavedReply) => void; onDelete: (reply: SavedReply) => void }) {
  const { t } = useTranslation("settings");
  return (
    <RowList>
      {replies.map((reply) => (
        <li key={reply.id} className="flex items-center justify-between gap-4 px-5 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium text-ink">{reply.name}</span>
            <span className="truncate text-[13px] text-muted">{firstLine(reply.body)}</span>
            <span className="text-xs text-muted">{t("savedReplies.usedCount", { count: reply.usageCount })}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton label={t("savedReplies.edit", { name: reply.name })} onClick={() => onEdit(reply)}>
              <Pencil className="size-4" aria-hidden="true" />
            </IconButton>
            <IconButton label={t("savedReplies.delete", { name: reply.name })} onClick={() => onDelete(reply)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
        </li>
      ))}
    </RowList>
  );
}

function DeleteSavedReplyDialog({ reply, onClose }: { reply: SavedReply; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const deleteSavedReply = useDeleteSavedReply();

  function confirm() {
    deleteSavedReply.mutate(reply.id, {
      onSuccess: () => {
        showToast(t("savedReplies.deleted"));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("savedReplies.deleteTitle", { name: reply.name })}
      body={t("savedReplies.deleteBody")}
      confirmLabel={t("savedReplies.deleteConfirm")}
      danger
      loading={deleteSavedReply.isPending}
      error={deleteSavedReply.isError ? errorMessage(deleteSavedReply.error, t("common:states.saveFailed")) : null}
    />
  );
}
