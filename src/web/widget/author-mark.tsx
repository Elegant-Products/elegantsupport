import { Sparkles } from "lucide-react";
import { initials } from "../lib/format";

/** Who wrote a reply: a teammate's initials, or the AI teammate's sparkle. Decoration: the name sits beside it. */
export function AuthorMark({ name, ai, brandColor }: { name: string; ai: boolean; brandColor: string }) {
  if (ai) {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: brandColor }} aria-hidden="true">
        <Sparkles className="size-3.5" />
      </span>
    );
  }
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-widget-text text-[10px] font-semibold text-white" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
