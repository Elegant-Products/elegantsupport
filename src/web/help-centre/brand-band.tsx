import type { ReactNode } from "react";

/**
 * The brand-coloured band under the header: the hero with its search on the
 * home page, a slimmer one with just the search on every other page.
 */
export function BrandBand({ children }: { children: ReactNode }) {
  return (
    <div className="bg-brand-500 text-white">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-6 pt-2 pb-8 text-center max-md:px-4">{children}</div>
    </div>
  );
}
