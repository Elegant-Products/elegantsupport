import { useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { Plus, Tag as TagIcon, Trash2 } from "lucide-react";
import type { Tag } from "../../../shared/types";
import { useDeleteTag, useTags } from "../../api/queries";
import { TagChip } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { EmptyCard, LoadingCard, RowList } from "../../components/layout";
import { SectionError } from "../../components/states";
import { ConfirmDialog } from "../../components/modal";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { SectionPage } from "../../components/section-layout";
import { NewTagModal } from "./tag-new-modal";

export function TagSettings() {
  const { t } = useTranslation("settings");
  const tags = useTags();
  const [newTagOpen, setNewTagOpen] = useState(false);
  useOpenOnNewParam(() => setNewTagOpen(true));
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);

  const newTagButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setNewTagOpen(true)}>
      {t("tags.new")}
    </Button>
  );

  return (
    <SectionPage title={t("nav.tags")} description={t("tags.description")} actions={newTagButton}>
      {tags.isPending ? <LoadingCard rows={4} /> : null}
      {tags.isError ? <SectionError what={t("tags.what")} onRetry={() => void tags.refetch()} retrying={tags.isFetching} /> : null}
      {tags.data?.length === 0 ? (
        <EmptyCard
          icon={<TagIcon className="size-5" aria-hidden="true" />}
          title={t("tags.empty.title")}
          body={t("tags.empty.body")}
          action={
            <Button variant="primary" onClick={() => setNewTagOpen(true)}>
              {t("tags.empty.action")}
            </Button>
          }
        />
      ) : null}
      {tags.data && tags.data.length > 0 ? <TagList tags={tags.data} onDelete={setTagToDelete} /> : null}
      {newTagOpen && tags.data ? <NewTagModal existingTags={tags.data} onClose={() => setNewTagOpen(false)} /> : null}
      {tagToDelete ? <DeleteTagDialog tag={tagToDelete} onClose={() => setTagToDelete(null)} /> : null}
    </SectionPage>
  );
}

function TagList({ tags, onDelete }: { tags: Tag[]; onDelete: (tag: Tag) => void }) {
  const { t } = useTranslation("settings");
  return (
    <RowList>
      {tags.map((tag) => (
        <li key={tag.id} className="flex items-center justify-between gap-3 px-5 py-3">
          <TagChip name={tag.name} color={tag.color} />
          <IconButton label={t("tags.delete", { name: tag.name })} onClick={() => onDelete(tag)}>
            <Trash2 className="size-4" aria-hidden="true" />
          </IconButton>
        </li>
      ))}
    </RowList>
  );
}

function DeleteTagDialog({ tag, onClose }: { tag: Tag; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const deleteTag = useDeleteTag();

  function confirm() {
    deleteTag.mutate(tag.id, {
      onSuccess: () => {
        showToast(t("tags.deleted"));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("tags.deleteTitle", { name: tag.name })}
      body={t("tags.deleteBody")}
      confirmLabel={t("tags.deleteConfirm")}
      danger
      loading={deleteTag.isPending}
      error={deleteTag.isError ? errorMessage(deleteTag.error, t("common:states.saveFailed")) : null}
    />
  );
}
