import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { copyText } from "../lib/clipboard";
import { IconButton } from "./button";
import { useToast } from "./toast";

/** How long a copy button shows its tick before going back to the copy icon. */
const COPIED_MS = 1600;

/**
 * Copies a value and says so with a toast. When the browser blocks the
 * clipboard, it selects the element showing the value so the user can copy it
 * themselves. CopyField and CopyButton both use it.
 */
export function useCopy(value: string, valueElementId: string) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (await copyText(value)) {
      setCopied(true);
      showToast(t("actions.copied"));
      setTimeout(() => setCopied(false), COPIED_MS);
      return;
    }
    const element = document.getElementById(valueElementId);
    if (element) {
      window.getSelection()?.selectAllChildren(element);
    }
  }

  return { copied, copy };
}

/** A small icon button that copies a value shown beside it, like a customer's email. */
export function CopyButton({ value, valueElementId, label }: { value: string; valueElementId: string; label: string }) {
  const { copied, copy } = useCopy(value, valueElementId);
  return (
    <IconButton size="small" label={label} onClick={copy}>
      {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </IconButton>
  );
}
