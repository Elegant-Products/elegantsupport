import type { ReactNode } from "react";
import { BrandMark } from "../../shell/brand-mark";
import { cx } from "../../lib/cx";

interface AuthCardProps {
  title: string;
  description: string;
  /** Sign-up has more fields, so it gets a wider card. */
  width?: "narrow" | "wide";
  children: ReactNode;
}

/** The centred card that sign-in and sign-up sit in. */
export function AuthCard({ title, description, width = "narrow", children }: AuthCardProps) {
  return (
    <main className="flex min-h-full items-center justify-center bg-paper px-4 py-10">
      <div className={cx("flex w-full flex-col gap-6 rounded-panel border border-line bg-surface p-8 max-sm:p-6", width === "wide" ? "max-w-md" : "max-w-sm")}>
        <header className="flex flex-col items-center gap-3 text-center">
          <BrandMark size={40} />
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            <p className="text-muted">{description}</p>
          </div>
        </header>
        {children}
      </div>
    </main>
  );
}
