import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { useHelpCentre } from "./help-centre-context";
import { helpCentreLink } from "./paths";

export interface Crumb {
  name: string;
  /** From helpCentrePaths. */
  path: string;
}

/** Search engines read the trail from structured data; a "<" in a title can't end the script early. */
function breadcrumbJson(crumbs: Crumb[], baseUrl: string): string {
  const items = [];
  let position = 1;
  for (const crumb of crumbs) {
    items.push({ "@type": "ListItem", position, name: crumb.name, item: `${baseUrl}${crumb.path}` });
    position += 1;
  }
  const json = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items });
  return json.replace(/</g, "\\u003c");
}

/** Home › Collection › Article. The last crumb is the current page. Also written as structured data. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  const { t } = useTranslation("helpCentre");
  const { site } = useHelpCentre();
  const lastIndex = crumbs.length - 1;

  return (
    <nav aria-label={t("breadcrumbs")}>
      <ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
        {crumbs.map((crumb, index) => (
          <li key={crumb.path} className="flex min-w-0 items-center gap-1">
            {index > 0 ? <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /> : null}
            {index === lastIndex ? (
              <span aria-current="page" className="text-ink">
                {crumb.name}
              </span>
            ) : (
              <Link to={helpCentreLink(crumb.path)} className="hover:text-brand-ink hover:underline">
                {crumb.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
      <script type="application/ld+json">{breadcrumbJson(crumbs, site.url)}</script>
    </nav>
  );
}
