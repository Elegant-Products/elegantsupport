import { useEffect } from "react";
import { useHelpCentre } from "./help-centre-context";

interface PageMetaProps {
  /** The page's own title. The help centre's title is added after it, except on the home page. */
  title: string | null;
  description: string;
  /** From helpCentrePaths. */
  path: string;
  /** Search results and missing pages ask search engines not to list them. */
  noIndex?: boolean;
}

/** The browser tab's title while the page is open. (index.html has its own <title>, which a rendered one wouldn't replace.) */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

/**
 * The page's title, description and canonical address, for search engines
 * and link previews. React puts the <meta> and <link> tags in the head.
 * Production renders these on the server, so crawlers see them without JavaScript.
 */
export function PageMeta({ title, description, path, noIndex = false }: PageMetaProps) {
  const { site } = useHelpCentre();
  const fullTitle = title === null ? site.title : `${title} | ${site.title}`;

  useDocumentTitle(fullTitle);

  return (
    <>
      <meta name="description" content={description} />
      <link rel="canonical" href={`${site.url}${path}`} />
      {noIndex ? <meta name="robots" content="noindex" /> : null}
    </>
  );
}
