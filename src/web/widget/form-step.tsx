import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, ShieldCheck } from "lucide-react";
import type { WidgetCustomerSettings } from "../../shared/types";
import { contactFormProblems, type ContactFormField } from "../../shared/widget";
import { TurnstileCheck, useTurnstileToken } from "./turnstile-check";
import { failureText } from "./widget-api";
import type { WidgetContactForm } from "./widget-source";
import { WidgetBackButton, WidgetButton, WidgetInput, WidgetTextarea } from "./widget-ui";

interface FormStepProps {
  settings: WidgetCustomerSettings;
  brandColor: string;
  initialMessage: string;
  /** The email the visitor last typed; empty when there's none. */
  knownEmail: string;
  /** Show "Attach a file" when the settings allow files. */
  canAttachFiles: boolean;
  /** The spam check's frame, while spam protection is on; null shows no check. */
  turnstileFrameUrl: string | null;
  /** Sends the message; rejects with what went wrong. */
  onSend: (form: WidgetContactForm) => Promise<void>;
  onBack: () => void;
  onSent: (email: string) => void;
}

type FormErrors = Partial<Record<ContactFormField, string>>;

/** Puts the cursor in the first field that needs fixing, once its error shows. */
function focusFirstProblem(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

/** The contact form: name and subject as the settings ask, then email and message. */
export function FormStep({ settings, brandColor, initialMessage, knownEmail, canAttachFiles, turnstileFrameUrl, onSend, onBack, onSent }: FormStepProps) {
  const { t } = useTranslation("widget");
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(knownEmail);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const turnstile = useTurnstileToken();

  function check(): FormErrors {
    const found: FormErrors = {};
    for (const field of contactFormProblems({ name, email, subject, message }, settings)) {
      found[field] = t(`form.errors.${field}`);
    }
    return found;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = check();
    setErrors(found);
    setSendError(null);
    if (Object.keys(found).length > 0) {
      focusFirstProblem(formRef.current);
      return;
    }
    if (turnstileFrameUrl && !turnstile.token) {
      setSendError(t("check.waiting"));
      return;
    }
    setSending(true);
    try {
      const form = { name: name.trim(), email: email.trim(), subject: subject.trim(), message: message.trim(), website, turnstileToken: turnstile.token };
      await onSend(form);
      onSent(email.trim());
    } catch (failure) {
      setSendError(failureText(failure, t("form.failed")));
      setSending(false);
      // The token was spent on this try, or refused: the next try needs a fresh one.
      if (turnstileFrameUrl) {
        turnstile.renew();
      }
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 p-[18px]">
      <WidgetBackButton onBack={onBack} />
      <p className="text-[18px] font-semibold">{t("form.title")}</p>
      {settings.nameField !== "hidden" ? (
        <WidgetInput
          label={t("form.name")}
          required={settings.nameField === "required"}
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
      ) : null}
      <WidgetInput
        label={t("form.email")}
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={errors.email}
      />
      {settings.subjectField !== "hidden" ? (
        <WidgetInput
          label={t("form.subject")}
          required={settings.subjectField === "required"}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          error={errors.subject}
        />
      ) : null}
      <WidgetTextarea label={t("form.message")} required value={message} onChange={(event) => setMessage(event.target.value)} error={errors.message} />
      {/* People never see this field; bots fill it in, and the message is then quietly dropped. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
      />
      {settings.attachments && canAttachFiles ? (
        <button type="button" className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-widget-muted hover:text-widget-text">
          <Paperclip className="size-3.5" aria-hidden="true" />
          {t("form.attach")}
        </button>
      ) : null}
      {turnstileFrameUrl ? <TurnstileCheck frameUrl={turnstileFrameUrl} check={turnstile} /> : null}
      {settings.spamProtection ? (
        <p className="inline-flex items-center gap-1.5 text-xs text-widget-muted">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {t("form.protected")}
        </p>
      ) : null}
      {sendError ? (
        <p role="alert" className="text-[13px] text-[var(--es-red)]">
          {sendError}
        </p>
      ) : null}
      <WidgetButton type="submit" brandColor={brandColor} loading={sending}>
        {t("form.send")}
      </WidgetButton>
    </form>
  );
}
