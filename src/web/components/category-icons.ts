import { BookOpen, ClipboardList, FlaskConical, KeyRound, Plug, Rocket, ShoppingCart, type LucideIcon } from "lucide-react";
import type { KbCategoryIcon } from "../../shared/types";

/** A knowledge base category's picture, the same one the help centre shows on its card (worker/help-centre/ui.tsx). */
export const categoryIcons: Record<KbCategoryIcon, LucideIcon> = {
  book: BookOpen,
  rocket: Rocket,
  key: KeyRound,
  form: ClipboardList,
  cart: ShoppingCart,
  plug: Plug,
  flask: FlaskConical,
};
