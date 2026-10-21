import type { ReactNode } from "react";
import { InlineMessage } from "../../components/states";

/** The row under a settings form: an error on the left, the save button on the right. */
export function FormFooter({ error, children }: { error: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error ? (
        <div className="mr-auto">
          <InlineMessage tone="error">{error}</InlineMessage>
        </div>
      ) : null}
      {children}
    </div>
  );
}
