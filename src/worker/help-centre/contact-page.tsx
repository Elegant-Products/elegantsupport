import type { Child } from "hono/jsx";
import { helpCentrePaths } from "../../shared/help-centre";
import type { StoredWidgetSettings, WidgetFieldRule } from "../../shared/types";
import { contactFormProblems, TURNSTILE_MESSAGE_KIND, type ContactFormField, type ContactFormValues } from "../../shared/widget";
import { HelpCentrePage } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { Breadcrumbs } from "./parts";
import { ButtonLink, Card, fieldClasses, PageFrame, SubmitButton } from "./ui";

/**
 * Contact us: the widget's contact form as a page, following the widget's
 * settings for the name and subject fields and spam protection, checked with the
 * widget's own rules (shared/widget.ts). Sending it creates a ticket (domain/contact-form.ts).
 */

export type ContactErrors = Partial<Record<ContactFormField, string>>;

/** A field bots fill in and people never see. A message with it filled in is quietly dropped. */
export const HONEYPOT_FIELD = "website";

/** The form's hidden field for Turnstile's token, filled in by /help-centre/spam-check.js. */
export const TURNSTILE_FIELD = "cf-turnstile-response";

/**
 * Cloudflare Turnstile, in the same frame as the widget's (routes/turnstile-frame.ts) on
 * the install's own address, since a site key only works on the hostnames it lists and a
 * host may serve the help centre on a customer's own domain. /help-centre/spam-check.js
 * loads the frame, puts each token it posts in TURNSTILE_FIELD, and gives the frame space
 * in the form only while the reader has something to do in it. Without JavaScript
 * the frame stays empty and so does the field, and the form is refused.
 */
function SpamCheck({ page, frameUrl }: { page: PageContext; frameUrl: string }) {
  return (
    <div data-spam-check="" data-frame-url={frameUrl} data-message-kind={TURNSTILE_MESSAGE_KIND} class="pointer-events-none absolute w-[300px] opacity-0">
      {/* Turnstile's flexible size: the form's full width (300px at least), 65px high. */}
      <iframe title={page.t("widget:check.frameTitle")} tabindex={-1} class="block h-[65px] w-full border-0" />
      <input type="hidden" name={TURNSTILE_FIELD} value="" />
      <script src="/help-centre/spam-check.js" defer />
    </div>
  );
}

/** What's wrong with each field, in the reader's language. */
export function checkContactForm(input: ContactFormValues, settings: StoredWidgetSettings, t: PageContext["t"]): ContactErrors {
  const errors: ContactErrors = {};
  for (const field of contactFormProblems(input, settings)) {
    errors[field] = t(`widget:form.errors.${field}`);
  }
  return errors;
}

interface FieldProps {
  page: PageContext;
  field: ContactFormField;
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
  settings: StoredWidgetSettings;
  values: ContactFormValues;
  errors: ContactErrors;
  /** A problem with the whole form, like a workspace that can't take messages yet. */
  formError: string | null;
  /** The spam check's frame address while the widget's spam protection is on (lib/turnstile.ts); null shows no check. */
  spamCheckUrl: string | null;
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
export function ContactPage({ page, settings, values, errors, formError, spamCheckUrl }: ContactPageProps) {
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
          {spamCheckUrl ? <SpamCheck page={page} frameUrl={spamCheckUrl} /> : null}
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
