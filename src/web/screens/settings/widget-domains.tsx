import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Globe, Plus, X } from "lucide-react";
import { Button, IconButton } from "../../components/button";
import { TextInput } from "../../components/fields";
import { isWebsiteHostname } from "../../../shared/widget";

interface WidgetDomainsProps {
  domains: string[];
  onChange: (domains: string[]) => void;
}

/** The sites allowed to show the widget. Anywhere else, the widget refuses to load. */
export function WidgetDomains({ domains, onChange }: WidgetDomainsProps) {
  const { t } = useTranslation("settings");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  /** Accepts "https://www.lumenplugins.com/pricing" and keeps "www.lumenplugins.com". */
  function hostnameFrom(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");
  }

  function add() {
    const hostname = hostnameFrom(draft);
    // The same rule the server checks the allowed sites with.
    if (!isWebsiteHostname(hostname)) {
      setError(t("widget.domains.invalid"));
      return;
    }
    if (domains.includes(hostname)) {
      setError(t("widget.domains.duplicate", { domain: hostname }));
      return;
    }
    onChange([...domains, hostname]);
    setDraft("");
    setError(null);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Not a <form>: it sits inside the settings form, and forms can't nest. Enter adds the site instead of saving. */}
      <div className="flex items-start gap-2">
        <TextInput
          label={t("widget.domains.label")}
          hint={t("widget.domains.hint")}
          placeholder="lumenplugins.com"
          value={draft}
          error={error}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          fieldClassName="flex-1"
        />
        <Button onClick={add} icon={<Plus className="size-4" aria-hidden="true" />} className="mt-[26px]">
          {t("widget.domains.add")}
        </Button>
      </div>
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
