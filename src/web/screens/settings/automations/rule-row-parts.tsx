import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import { Button, IconButton } from "../../../components/button";

/**
 * The pieces every line of the rule sentence shares: the connecting word on
 * the left ("When", "If", "and", "Then"), the controls, and a remove button.
 */

/** Empty ids read as "nothing picked yet" in a dropdown. */
export function picked(id: string): string | null {
  if (id === "") {
    return null;
  }
  return id;
}

export function SentenceLine({ word, children, onRemove, removeLabel }: { word: string; children: ReactNode; onRemove?: () => void; removeLabel?: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-12 shrink-0 pt-2.5 text-[13px] font-medium text-muted">{word}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-2">{children}</div>
      {onRemove ? (
        <IconButton label={removeLabel ?? ""} onClick={onRemove}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      ) : null}
    </div>
  );
}

export function AddLineButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="pl-14">
      <Button size="small" variant="ghost" icon={<Plus className="size-4" aria-hidden="true" />} onClick={onClick}>
        {label}
      </Button>
    </div>
  );
}

/** The first line of a list starts with its own word ("If", "Then"); the rest start with "and". */
export function useLineWord(first: string) {
  const { t } = useTranslation("automations");
  return (index: number) => {
    if (index === 0) {
      return first;
    }
    return t("editor.and");
  };
}
