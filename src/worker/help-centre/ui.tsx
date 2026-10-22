import type { Child } from "hono/jsx";
import { matchRanges } from "../../shared/highlight";
import type { KbCategoryIcon } from "../../shared/types";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "../../web/components/button-classes";
import { borderFor, controlBase } from "../../web/components/field-classes";
import { readableShade } from "../../web/lib/color";
import { cx } from "../../web/lib/cx";
import { initials } from "../../web/lib/format";
import { AlertTriangle, BookOpen, ClipboardList, FlaskConical, Icon, KeyRound, Plug, Rocket, ShoppingCart } from "./icons";

/**
 * The dashboard's components the help centre uses, rendered on the server.
 * Buttons and fields take their classes from the same modules as the React
 * components (button-classes.ts, field-classes.ts). The few one-line layouts
 * below repeat their React twin's classes, named beside each.
 */

type PageWidth = "narrow" | "standard";

const pageWidthClass: Record<PageWidth, string> = {
  narrow: "max-w-3xl",
  standard: "max-w-5xl",
};

/** PageFrame in components/layout.tsx. */
export function PageFrame({ width = "standard", children }: { width?: PageWidth; children: Child }) {
  return <div class={cx("@container mx-auto flex flex-col gap-6 px-6 py-6 max-md:px-4", pageWidthClass[width])}>{children}</div>;
}

/** Card in components/layout.tsx. */
export function Card({ children }: { children: Child }) {
  return <div class="rounded-panel border border-line bg-surface">{children}</div>;
}

/** RowList in components/layout.tsx. */
export function RowList({ children }: { children: Child }) {
  return (
    <Card>
      <ul class="divide-y divide-line">{children}</ul>
    </Card>
  );
}

/** EmptyState in components/states.tsx. */
export function EmptyState({ icon, title, body, action }: { icon?: Child; title: string; body: string; action?: Child }) {
  return (
    <div class="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon ? <div class="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-ink">{icon}</div> : null}
      <div class="flex max-w-sm flex-col gap-1">
        <p class="text-[15px] font-semibold text-ink">{title}</p>
        <p class="text-muted">{body}</p>
      </div>
      {action}
    </div>
  );
}

/** Callout's warning in components/callout.tsx. */
export function WarningCallout({ title, children }: { title: string; children: Child }) {
  return (
    <div role="alert" class="flex items-start gap-2.5 rounded-control bg-warn-bg p-3">
      <span class="mt-0.5 shrink-0 text-warn">
        <Icon icon={AlertTriangle} className="size-4" />
      </span>
      <div class="flex min-w-0 flex-col gap-0.5">
        <p class="font-medium text-ink">{title}</p>
        <div class="text-text">{children}</div>
      </div>
    </div>
  );
}

interface ButtonLook {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: Child;
  children: Child;
}

/** A link that looks like a Button. */
export function ButtonLink({ href, variant = "secondary", size = "default", icon, children }: ButtonLook & { href: string }) {
  return (
    <a href={href} class={buttonClasses(variant, size, undefined)}>
      {icon}
      {children}
    </a>
  );
}

/** A form's button. */
export function SubmitButton({ variant = "secondary", size = "default", icon, children, name, value }: ButtonLook & { name?: string; value?: string }) {
  return (
    <button type="submit" name={name} value={value} class={buttonClasses(variant, size, undefined)}>
      {icon}
      {children}
    </button>
  );
}

/** The class names of TextInput's and Textarea's control, with room for a leading icon. */
export function fieldClasses(hasError: boolean, extra: string): string {
  return cx(controlBase, borderFor(hasError), extra);
}

// ---------- Help-centre pieces ----------

/** BrandBand: the hero with its search on the home page, a slimmer one with just the search on every other page. */
export function BrandBand({ children }: { children: Child }) {
  return (
    <div class="bg-brand-500 text-white">
      <div class="mx-auto flex max-w-5xl flex-col items-center gap-3 px-6 pt-2 pb-8 text-center max-md:px-4">{children}</div>
    </div>
  );
}

const collectionIcons = {
  rocket: Rocket,
  key: KeyRound,
  form: ClipboardList,
  cart: ShoppingCart,
  plug: Plug,
  flask: FlaskConical,
  book: BookOpen,
} satisfies Record<KbCategoryIcon, unknown>;

/** A collection's icon on a brand-tinted tile. Decoration: the collection's name says what it is. */
export function CollectionIcon({ icon, size = "default" }: { icon: KbCategoryIcon; size?: "default" | "large" }) {
  if (size === "large") {
    return (
      <span class="flex size-12 shrink-0 items-center justify-center rounded-panel bg-brand-50 text-brand-ink" aria-hidden="true">
        <Icon icon={collectionIcons[icon]} className="size-6" />
      </span>
    );
  }
  return (
    <span class="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-ink" aria-hidden="true">
      <Icon icon={collectionIcons[icon]} className="size-5" />
    </span>
  );
}

/** WorkspaceLogo in components/workspace-logo.tsx: the logo on a white tile, or the initials in a readable shade of the brand colour. */
export function WorkspaceLogo({ name, logoUrl, brandColor }: { name: string; logoUrl: string | null; brandColor: string }) {
  if (logoUrl) {
    return (
      <span class="flex h-8 max-w-32 shrink-0 items-center rounded-control bg-white p-1" aria-hidden="true">
        <img src={logoUrl} alt="" class="h-full w-auto max-w-full object-contain" />
      </span>
    );
  }
  return (
    <span
      class="flex size-8 shrink-0 items-center justify-center rounded-control bg-white text-[13px] font-bold"
      style={`color: ${readableShade(brandColor)}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** Text with each word of the query marked, like the dashboard's Highlight. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) {
    return <>{text}</>;
  }
  const parts: Child[] = [];
  let position = 0;
  for (const [start, end] of ranges) {
    if (start > position) {
      parts.push(text.slice(position, start));
    }
    parts.push(<mark class="rounded-sm bg-brand-100 text-ink">{text.slice(start, end)}</mark>);
    position = end;
  }
  if (position < text.length) {
    parts.push(text.slice(position));
  }
  return <>{parts}</>;
}
