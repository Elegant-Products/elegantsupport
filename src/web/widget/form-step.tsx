import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import type { WidgetCustomerSettings } from "../../shared/types";
import { contactFormProblems, type ContactFormField, type ContactFormValues } from "../../shared/widget";
import { ReplyTime } from "./home-parts";
import { TurnstileCheck, useSpamCheck } from "./turnstile-check";
import type { ContactDraft } from "./use-contact-draft";
import { failureText } from "./widget-api";
import type { WidgetContactForm } from "./widget-source";
import { WidgetBackButton, WidgetButton, WidgetInput, WidgetTextarea } from "./widget-ui";

interface FormStepProps {
  settings: WidgetCustomerSettings;
  brandColor: string;
  teamOnline: boolean;
  draft: ContactDraft;
  /** The spam check's frame, while spam protection is on; null shows no check. */
  turnstileFrameUrl: string | null;
  /** Offered when the form won't send; null when there's no address to offer. */
  supportEmail: string | null;
  /** Sends the message and moves on to what comes next; rejects with what went wrong. */
  onSend: (form: WidgetContactForm) => Promise<void>;
  /** Null beside the tabs, where the header above has the title and there is nothing to go back to. */
  onBack: (() => void) | null;
}

type FormErrors = Partial<Record<ContactFormField, string>>;

/** Puts the cursor in the first field that needs fixing, once its error shows. */
function focusFirstProblem(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

/** The widget's one form: name and subject as the settings ask, then email and message. */
export function FormStep({ settings, brandColor, teamOnline, draft, turnstileFrameUrl, supportEmail, onSend, onBack }: FormStepProps) {
  const { t } = useTranslation("widget");
  const formRef = useRef<HTMLFormElement>(null);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  /** The customer pressed Send and the spam check hasn't passed yet: the message goes as soon as it does. */
  const [held, setHeld] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const check = useSpamCheck(turnstileFrameUrl);
  const { values } = draft;
  const waitingForCheck = held && !check.ready;
  const checkFailed = waitingForCheck && check.failed;

  function findErrors(): FormErrors {
    const found: FormErrors = {};
    for (const field of contactFormProblems(values, settings)) {
      found[field] = t(`form.errors.${field}`);
    }
    return found;
  }

  async function send() {
    setSending(true);
    try {
      await onSend({
        name: values.name.trim(),
        email: values.email.trim(),
        subject: values.subject.trim(),
        message: values.message.trim(),
        website,
        turnstileToken: check.token,
      });
    } catch (failure) {
      setSendError(failureText(failure, t("form.failed")));
      setSending(false);
      // The token was spent on this try, or refused: the next try needs a fresh one.
      check.restart();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) {
      return;
    }
    const found = findErrors();
    setErrors(found);
    setSendError(null);
    if (Object.keys(found).length > 0) {
      setHeld(false);
      focusFirstProblem(formRef.current);
      return;
    }
    if (check.failed) {
      check.restart();
    }
    setHeld(true);
  }

  useEffect(() => {
    if (held && check.ready) {
      setHeld(false);
      void send();
    }
  }, [held, check.ready]);

  let problem = sendError;
  if (checkFailed) {
    problem = t("check.stopped");
  }

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-3 p-[18px]">
      {onBack ? (
        <>
          <WidgetBackButton onBack={onBack} />
          <p className="text-[18px] font-semibold">{t("form.title")}</p>
        </>
      ) : null}
      <ReplyTime liveChat={settings.liveChat} teamOnline={teamOnline} />
      {settings.nameField !== "hidden" ? (
        <WidgetInput
          label={t("form.name")}
          required={settings.nameField === "required"}
          autoComplete="name"
          value={values.name}
          onChange={(event) => draft.change("name", event.target.value)}
          error={errors.name}
        />
      ) : null}
      <WidgetInput
        label={t("form.email")}
        type="email"
        required
        autoComplete="email"
        value={values.email}
        onChange={(event) => draft.change("email", event.target.value)}
        error={errors.email}
      />
      {settings.subjectField !== "hidden" ? (
        <WidgetInput
          label={t("form.subject")}
          required={settings.subjectField === "required"}
          value={values.subject}
          onChange={(event) => draft.change("subject", event.target.value)}
          error={errors.subject}
        />
      ) : null}
      <WidgetTextarea
        label={t("form.message")}
        required
        value={values.message}
        onChange={(event) => draft.change("message", event.target.value)}
        error={errors.message}
      />
      {/* People never see this field; bots fill it in, and the message is then dropped. */}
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
      <TurnstileCheck check={check} />
      {settings.spamProtection ? (
        <p className="inline-flex items-center gap-1.5 text-xs text-widget-muted">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {t("form.protected")}
        </p>
      ) : null}
      {problem ? <SendProblem text={problem} values={values} supportEmail={supportEmail} brandColor={brandColor} /> : null}
      {waitingForCheck && !checkFailed ? (
        <p role="status" className="text-[13px] text-widget-muted">
          {t("check.waiting")}
        </p>
      ) : null}
      <WidgetButton type="submit" brandColor={brandColor} loading={sending || (waitingForCheck && !checkFailed)}>
        {checkFailed ? t("tryAgain") : t("form.send")}
      </WidgetButton>
    </form>
  );
}

/** The customer's own email app, with what they wrote already in it. */
function emailLink(supportEmail: string, values: ContactFormValues): string {
  const subject = encodeURIComponent(values.subject);
  const body = encodeURIComponent(values.message);
  return `mailto:${supportEmail}?subject=${subject}&body=${body}`;
}

interface SendProblemProps {
  text: string;
  values: ContactFormValues;
  supportEmail: string | null;
  brandColor: string;
}

/** Why the message didn't go, and a way to reach the team without the form. */
function SendProblem({ text, values, supportEmail, brandColor }: SendProblemProps) {
  const { t } = useTranslation("widget");
  return (
    <div role="alert" className="flex flex-col items-start gap-1 text-[13px]">
      <p className="text-[var(--es-red)]">{text}</p>
      {supportEmail ? (
        <a href={emailLink(supportEmail, values)} className="font-semibold hover:underline" style={{ color: brandColor }}>
          {t("form.emailInstead")}
        </a>
      ) : null}
    </div>
  );
}
