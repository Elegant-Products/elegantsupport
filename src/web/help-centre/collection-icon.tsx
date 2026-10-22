import { BookOpen, ClipboardList, FlaskConical, KeyRound, Plug, Rocket, ShoppingCart, type LucideIcon } from "lucide-react";
import type { KbCategoryIcon } from "../../shared/types";

const icons: Record<KbCategoryIcon, LucideIcon> = {
  rocket: Rocket,
  key: KeyRound,
  form: ClipboardList,
  cart: ShoppingCart,
  plug: Plug,
  flask: FlaskConical,
  book: BookOpen,
};

/** A collection's icon on a brand-tinted tile. Decoration: the collection's name says what it is. */
export function CollectionIcon({ icon, size = "default" }: { icon: KbCategoryIcon; size?: "default" | "large" }) {
  const Icon = icons[icon];
  if (size === "large") {
    return (
      <span className="flex size-12 shrink-0 items-center justify-center rounded-panel bg-brand-50 text-brand-ink" aria-hidden="true">
        <Icon className="size-6" />
      </span>
    );
  }
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-ink" aria-hidden="true">
      <Icon className="size-5" />
    </span>
  );
}
