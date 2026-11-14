import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Globe, Plus, X } from "lucide-react";
import { Button, IconButton } from "../../components/button";
import { describedBy, FieldShell, TextInput } from "../../components/fields";
import { isWebsiteHostname } from "../../../shared/widget";

const DOMAIN_FIELD_ID = "widget-domain";

/** Accepts "https://www.elegantproducts.ai/pricing" and keeps "www.elegantproducts.ai". */
function hostnameFrom(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

/**
 * The address typed into the "Allowed websites" field, which counts as
 * unsaved until it is added to the list. Save adds a valid one for you and
 * stops on an invalid one, so a typed site is never dropped silently.
 */
export function useDomainStaging(domains: string[], onChange: (domains: string[]) => void) {
  const { t } = useTranslation("settings");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  function changeDraft(value: string) {
    setDraft(value);
    setError(null);
  }

  const hasDraft = draft.trim() !== "";

  /** The list with the typed address on the end. Null, with the reason shown under the field, when the address can't be added. */
  function domainsWithDraft(): string[] | null {
    const hostname = hostnameFrom(draft);
    // The same rule the server checks the allowed sites with.
    if (!isWebsiteHostname(hostname)) {
      setError(t("widget.domains.invalid"));
      return null;
    }
    if (domains.includes(hostname)) {
      setError(t("widget.domains.duplicate", { domain: hostname }));
      return null;
    }
    return [...domains, hostname];
  }

  /** Add (button or Enter): puts the typed address on the list. */
  function addDraft() {
    const next = domainsWithDraft();
    if (next !== null) {
      onChange(next);
      setDraft("");
    }
  }

  /** For Save: the list to save, with the typed address added if there is one. Null when that address can't be added. */
  function addDraftBeforeSave(): string[] | null {
    if (!hasDraft) {
      return domains;
    }
    const next = domainsWithDraft();
    if (next !== null) {
      onChange(next);
      setDraft("");
    }
    return next;
  }

  return { draft, error, hasDraft, changeDraft, addDraft, addDraftBeforeSave };
}

interface WidgetDomainsProps {
  domains: string[];
  onChange: (domains: string[]) => void;
  staging: ReturnType<typeof useDomainStaging>;
}

/** The sites allowed to show the widget. Anywhere else, the widget refuses to load. */
export function WidgetDomains({ domains, onChange, staging }: WidgetDomainsProps) {
  const { t } = useTranslation("settings");
  const hint = t("widget.domains.hint");

  return (
    <div className="flex flex-col gap-3">
      {/* Not a <form>: it sits inside the settings form, and forms can't nest. Enter adds the site instead of saving. */}
      <FieldShell id={DOMAIN_FIELD_ID} label={t("widget.domains.label")} hint={hint} error={staging.error}>
        <div className="flex items-center gap-2">
          <TextInput
            id={DOMAIN_FIELD_ID}
            placeholder={t("widget.domains.placeholder")}
            value={staging.draft}
            invalid={Boolean(staging.error)}
            aria-describedby={describedBy(DOMAIN_FIELD_ID, staging.error, hint)}
            onChange={(event) => staging.changeDraft(event.target.value)}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.key === "Enter") {
                event.preventDefault();
                staging.addDraft();
              }
            }}
            fieldClassName="flex-1"
          />
          <Button onClick={() => staging.addDraft()} icon={<Plus className="size-4" aria-hidden="true" />}>
            {t("widget.domains.add")}
          </Button>
        </div>
      </FieldShell>
      {domains.length === 0 ? <p className="text-[13px] text-muted">{t("widget.domains.empty")}</p> : null}
      {domains.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {domains.map((domain) => (
            <li key={domain} className="flex items-center gap-2.5 py-1.5 pr-1.5 pl-3">
              <Globe className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="flex-1 truncate font-mono text-[13px] text-ink">{domain}</span>
              <IconButton label={t("widget.domains.remove", { domain })} size="small" onClick={() => onChange(domains.filter((item) => item !== domain))}>
                <X className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
