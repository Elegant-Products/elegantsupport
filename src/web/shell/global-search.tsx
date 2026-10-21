import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { TextInput } from "../components/fields";

/**
 * Searches tickets from anywhere. Press / to focus it. Results open in the
 * inbox's "All open" view with the search applied.
 */
export function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const search = query.trim();
    if (search === "") {
      return;
    }
    navigate(`/inbox/all?search=${encodeURIComponent(search)}`);
  }

  return (
    <form role="search" onSubmit={submit} className="w-full max-w-md">
      <TextInput
        ref={inputRef}
        search
        compact
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("topbar.search")}
        aria-label={t("topbar.search")}
        trailing={<kbd className="mr-1.5 rounded border border-line bg-sunken px-1.5 text-[11px] text-muted">{t("topbar.searchShortcut")}</kbd>}
      />
    </form>
  );
}
