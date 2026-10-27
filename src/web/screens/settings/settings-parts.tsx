import type { ReactNode } from "react";
import { UnsavedHint } from "../../components/leave-guard";
import { InlineMessage } from "../../components/states";

interface FormFooterProps {
  error: string | null;
  /** True while the form differs from what is saved: "Unsaved changes" shows beside the button. */
  unsaved: boolean;
  children: ReactNode;
}

/** The row under a settings form: an error on the left, the unsaved hint and the save button on the right. */
export function FormFooter({ error, unsaved, children }: FormFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error ? (
        <div className="mr-auto">
          <InlineMessage tone="error">{error}</InlineMessage>
        </div>
      ) : null}
      {unsaved ? <UnsavedHint /> : null}
      {children}
    </div>
  );
}
