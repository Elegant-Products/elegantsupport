import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import type { Id, Ticket } from "../../../shared/types";
import { useTags } from "../../api/queries";
import { TagChip, TagDot } from "../../components/badges";
import { Button } from "../../components/button";
import { Menu, MenuItem } from "../../components/menu";
import { PropertyRow } from "../../components/property-list";

/** The Tags row of the ticket's properties: each tag as a chip with a remove button, and Add tag. */
export function TicketTagsRow({ ticket, onChange }: { ticket: Ticket; onChange: (tagIds: Id[]) => void }) {
  const { t } = useTranslation("inbox");
  const tags = useTags();
  const applied = tags.data?.filter((tag) => ticket.tagIds.includes(tag.id)) ?? [];
  const available = tags.data?.filter((tag) => !ticket.tagIds.includes(tag.id)) ?? [];

  return (
    <PropertyRow label={t("ticket.tags")}>
      {applied.map((tag) => (
        <TagChip
          key={tag.id}
          name={tag.name}
          color={tag.color}
          removeLabel={t("ticket.removeTag", { name: tag.name })}
          onRemove={() => onChange(ticket.tagIds.filter((id) => id !== tag.id))}
        />
      ))}
      <Menu
        width={200}
        align="end"
        trigger={(props) => (
          <Button {...props} size="small" variant="ghost" icon={<Plus className="size-3.5" />}>
            {t("ticket.addTag")}
          </Button>
        )}
      >
        {available.length === 0 ? <p className="px-2 py-2 text-[13px] text-muted">{t("ticket.noTagsLeft")}</p> : null}
        {available.map((tag) => (
          <MenuItem key={tag.id} icon={<TagDot color={tag.color} />} onSelect={() => onChange([...ticket.tagIds, tag.id])}>
            {tag.name}
          </MenuItem>
        ))}
      </Menu>
    </PropertyRow>
  );
}
