import { useTranslation } from "react-i18next";
import { cx } from "../lib/cx";
import type { ArticleHeading } from "./article-body";

/** Articles with at least this many headings get a table of contents. */
export const MIN_HEADINGS_FOR_CONTENTS = 3;

/** "On this page": a link to each heading of a long article. */
export function TableOfContents({ headings }: { headings: ArticleHeading[] }) {
  const { t } = useTranslation("helpCentre");
  return (
    <nav aria-labelledby="help-centre-contents" className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-4">
      <h2 id="help-centre-contents" className="text-[13px] font-semibold text-ink">
        {t("article.contents")}
      </h2>
      <ol className="flex flex-col gap-1.5 text-[13px]">
        {headings.map((heading) => (
          <li key={heading.id} className={cx(heading.level === 3 && "pl-3")}>
            <a href={`#${heading.id}`} className="text-muted hover:text-brand-ink hover:underline">
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
