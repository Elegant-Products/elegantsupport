import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "../components/button";
import { TextInput } from "../components/fields";
import { focusField } from "../lib/validation";
import { helpCentreLink, helpCentrePaths } from "./paths";

const SEARCH_FIELD_ID = "help-centre-search";

/** The search field at the top of every help-centre page. Searching opens the results page. */
export function SearchBox({ initialQuery = "" }: { initialQuery?: string }) {
  const { t } = useTranslation("helpCentre");
  const navigate = useNavigate();
  const [query, setQuery] = useState(initialQuery);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    // Nothing to search for yet: keep the cursor in the field.
    if (trimmed === "") {
      focusField(SEARCH_FIELD_ID);
      return;
    }
    navigate(helpCentreLink(helpCentrePaths.search(trimmed)));
  }

  return (
    <form role="search" onSubmit={submit} className="flex w-full max-w-xl items-start gap-2">
      <TextInput
        id={SEARCH_FIELD_ID}
        search
        aria-label={t("search.label")}
        placeholder={t("search.placeholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        fieldClassName="flex-1"
      />
      <Button type="submit">{t("search.submit")}</Button>
    </form>
  );
}
