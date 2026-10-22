import type { Child } from "hono/jsx";
import { isValidEmail } from "../../shared/email";
import { helpCentrePaths } from "../../shared/help-centre";
import type { WidgetFieldRule, WidgetSettings } from "../../shared/types";
import type { ContactFormInput } from "../domain/contact-form";
import { HelpCentrePage } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { Breadcrumbs } from "./parts";
import { ButtonLink, Card, fieldClasses, PageFrame, SubmitButton } from "./ui";

/**
 * Contact us, until the website widget's own bundle exists: the widget's
 * contact form as a page, following the widget's settings for the name and
 * subject fields. Sending it creates a ticket (domain/contact-form.ts).
 */

export type ContactField = keyof ContactFormInput;
export type ContactErrors = Partial<Record<ContactField, string>>;

/** A field bots fill in and people never see. A message with it filled in is quietly dropped. */
export const HONEYPOT_FIELD = "website";

/** The widget's form rules (widget/form-step.tsx), checked on the server. */
export function checkContactForm(input: ContactFormInput, settings: WidgetSettings, t: PageContext["t"]): ContactErrors {
  const errors: ContactErrors = {};
  if (settings.nameField === "required" && input.name === "") {
    errors.name = t("widget:form.errors.name");
  }
  if (!isValidEmail(input.email)) {
    errors.email = t("widget:form.errors.email");
  }
  if (settings.subjectField === "required" && input.subject === "") {
    errors.subject = t("widget:form.errors.subject");
  }
  if (input.message === "") {
    errors.message = t("widget:form.errors.message");
  }
  return errors;
}

interface FieldProps {
  page: PageContext;
  field: ContactField;
  label: string;
  required: boolean;
  value: string;
  error: string | undefined;
  type?: "text" | "email";
  multiline?: boolean;
}

/** Label, control and error, like the dashboard's TextInput and Textarea. */
function Field({ page, field, label, required, value, error, type = "text", multiline = false }: FieldProps) {
  const id = `contact-${field}`;
  const errorId = `${id}-error`;
  let control: Child = (
    <input
      id={id}
      name={field}
      type={type}
      value={value}
      required={required}
      aria-invalid={error ? "true" : undefined}
      aria-describedby={error ? errorId : undefined}
      class={fieldClasses(Boolean(error), "h-control px-3 text-sm")}
    />
  );
  if (multiline) {
    control = (
      <textarea
        id={id}
        name={field}
        rows={6}
        required={required}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? errorId : undefined}
        class={fieldClasses(Boolean(error), "resize-y px-3 py-2.5 text-sm leading-relaxed")}
      >
        {value}
      </textarea>
    );
  }
  return (
    <div class="flex min-w-0 flex-col gap-1.5">
      <label for={id} class="text-[13px] font-medium text-ink">
        {label}
        {required ? (
          <>
            <span class="ml-1 text-brand-ink" aria-hidden="true">
              *
            </span>
            <span class="sr-only"> ({page.t("common:states.required")})</span>
          </>
        ) : null}
      </label>
      {control}
      {error ? (
        <p id={errorId} role="alert" class="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A field the settings may hide; shown as required or optional otherwise. */
function OptionalField({ rule, ...props }: Omit<FieldProps, "required"> & { rule: WidgetFieldRule }) {
  if (rule === "hidden") {
    return null;
  }
  return <Field {...props} required={rule === "required"} />;
}

interface ContactPageProps {
  page: PageContext;
  settings: WidgetSettings;
  values: ContactFormInput;
  errors: ContactErrors;
  /** A problem with the whole form, like a workspace that can't take messages yet. */
  formError: string | null;
}

function ContactFrame({ page, children }: { page: PageContext; children: Child }) {
  const { site, t } = page;
  const path = helpCentrePaths.contact();
  const meta = { title: t("contact.pageTitle"), description: t("contact.description", { name: site.workspaceName }), path, noIndex: true };
  return (
    <HelpCentrePage page={page} meta={meta}>
      <PageFrame width="narrow">
        <Breadcrumbs
          page={page}
          crumbs={[
            { name: site.title, path: helpCentrePaths.home },
            { name: t("contact.crumb"), path },
          ]}
        />
        {children}
      </PageFrame>
    </HelpCentrePage>
  );
}

/** /contact: the form, with what the reader typed and what's wrong with it after a failed send. */
export function ContactPage({ page, settings, values, errors, formError }: ContactPageProps) {
  const { t, site } = page;
  return (
    <ContactFrame page={page}>
      <div class="flex flex-col gap-1">
        <h1 class="text-xl font-semibold tracking-tight text-ink">{t("widget:form.title")}</h1>
        <p class="text-muted">{t("contact.description", { name: site.workspaceName })}</p>
      </div>
      <Card>
        <form method="post" action={pageLink(page, helpCentrePaths.contact())} novalidate class="flex flex-col gap-4 p-5">
          {formError ? (
            <p role="alert" class="text-[13px] text-danger">
              {formError}
            </p>
          ) : null}
          <OptionalField page={page} field="name" rule={settings.nameField} label={t("widget:form.name")} value={values.name} error={errors.name} />
          <Field page={page} field="email" type="email" required label={t("widget:form.email")} value={values.email} error={errors.email} />
          <OptionalField
            page={page}
            field="subject"
            rule={settings.subjectField}
            label={t("widget:form.subject")}
            value={values.subject}
            error={errors.subject}
          />
          <Field page={page} field="message" multiline required label={t("widget:form.message")} value={values.message} error={errors.message} />
          <div class="hidden" aria-hidden="true">
            <input type="text" name={HONEYPOT_FIELD} tabindex={-1} autocomplete="off" />
          </div>
          <div>
            <SubmitButton variant="primary">{t("widget:form.send")}</SubmitButton>
          </div>
        </form>
      </Card>
    </ContactFrame>
  );
}

/** After sending: where the reply will go, and the way back. */
export function ContactSentPage({ page, email }: { page: PageContext; email: string }) {
  const { t } = page;
  return (
    <ContactFrame page={page}>
      <Card>
        <div role="status" class="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div class="flex max-w-sm flex-col gap-1">
            <h1 class="text-[15px] font-semibold text-ink">{t("widget:sent.title")}</h1>
            <p class="text-muted">{t("widget:sent.body", { email })}</p>
          </div>
          <ButtonLink href={pageLink(page, helpCentrePaths.home)}>{t("contact.back")}</ButtonLink>
        </div>
      </Card>
    </ContactFrame>
  );
}
