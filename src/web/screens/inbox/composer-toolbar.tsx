import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MessageSquareText } from "lucide-react";
import { useSavedReplies } from "../../api/queries";
import { Button, IconButton } from "../../components/button";
import { Menu, MenuItem } from "../../components/menu";
import { Spinner } from "../../components/states";

/** The actions on a composer's toolbar line. The reply composer and the New conversation view share them. */

/** Inserts one of the workspace's saved replies. */
export function SavedRepliesMenu({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useTranslation("inbox");
  const savedReplies = useSavedReplies();

  return (
    <Menu
      align="end"
      width={280}
      trigger={(props) => <ToolbarAction {...props} label={t("composer.savedReplies")} icon={<MessageSquareText className="size-4" aria-hidden="true" />} />}
    >
      {savedReplies.data?.length === 0 ? <p className="px-2 py-2 text-[13px] text-muted">{t("composer.noSavedReplies")}</p> : null}
      {savedReplies.data?.map((reply) => (
        <MenuItem key={reply.id} onSelect={() => onPick(reply.body)}>
          {reply.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

export interface ToolbarActionProps extends ComponentProps<"button"> {
  label: string;
  icon: ReactNode;
  loading?: boolean;
}

/**
 * A composer toolbar action. In a wide composer it shows its text label; when
 * the conversation column is narrow it shows only its icon, named by its
 * tooltip, so it stays on the line with the Reply/Note switch.
 */
export function ToolbarAction({ label, icon, loading = false, disabled, ...rest }: ToolbarActionProps) {
  let shownIcon = icon;
  if (loading) {
    shownIcon = <Spinner size={14} />;
  }
  return (
    <>
      <Button {...rest} size="small" variant="ghost" icon={icon} loading={loading} disabled={disabled} className="@max-md:hidden">
        {label}
      </Button>
      <IconButton {...rest} size="small" label={label} disabled={disabled || loading} aria-busy={loading || undefined} className="@min-md:hidden">
        {shownIcon}
      </IconButton>
    </>
  );
}
