import { useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { Plus, Tag as TagIcon, Trash2 } from "lucide-react";
import type { Tag } from "../../../shared/types";
import { useTags } from "../../api/queries";
import { TagChip } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { EmptyCard, LoadingCard, RowList } from "../../components/layout";
import { InlineMessage, SectionError } from "../../components/states";
import { SectionPage } from "../../components/section-layout";
import { useTrashActions } from "../../trash/use-trash-actions";
import { NewTagModal } from "./tag-new-modal";
import { useCanTrash } from "../../lib/permissions";

export function TagSettings() {
  const { t } = useTranslation("settings");
  const tags = useTags();
  const [newTagOpen, setNewTagOpen] = useState(false);
  useOpenOnNewParam(() => setNewTagOpen(true));
  const trash = useTrashActions();

  function moveToTrash(tag: Tag) {
    void trash.moveToTrash({ kind: "tag", id: tag.id, name: tag.name });
  }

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
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      {tags.data && tags.data.length > 0 ? <TagList tags={tags.data} onTrash={moveToTrash} /> : null}
      {newTagOpen && tags.data ? <NewTagModal existingTags={tags.data} onClose={() => setNewTagOpen(false)} /> : null}
    </SectionPage>
  );
}

function TagList({ tags, onTrash }: { tags: Tag[]; onTrash: (tag: Tag) => void }) {
  const { t } = useTranslation("settings");
  // Agents can add tags; moving one to Trash takes Manage settings.
  const canTrash = useCanTrash("tag");
  return (
    <RowList>
      {tags.map((tag) => (
        <li key={tag.id} className="flex items-center justify-between gap-3 px-5 py-3">
          <TagChip name={tag.name} color={tag.color} />
          {canTrash ? (
            <IconButton label={t("trash:actions.moveNamed", { name: tag.name })} onClick={() => onTrash(tag)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          ) : null}
        </li>
      ))}
    </RowList>
  );
}
