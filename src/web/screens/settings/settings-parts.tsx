import type { ReactNode } from "react";
import { InlineMessage } from "../../components/states";
import { PageHeader } from "../../components/layout";

/** Pieces only the settings screens share: the page frame and the save row. */

export function SettingsPage({ title, description, actions, children }: { title: string; description: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </div>
  );
}

/** The row under a form: an error on the left, the save button on the right. */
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
