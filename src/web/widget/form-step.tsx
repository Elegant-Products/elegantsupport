import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, ShieldCheck } from "lucide-react";
import type { WidgetSettings } from "../../shared/types";
import { isValidEmail } from "../lib/validation";
import { WidgetBackButton, WidgetButton, WidgetInput, WidgetTextarea } from "./widget-ui";

interface FormStepProps {
  settings: WidgetSettings;
  brandColor: string;
  initialMessage: string;
  onBack: () => void;
  onSent: (email: string) => void;
}

interface FormErrors {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

/** The contact form: name and subject as the settings ask, then email and message. */
export function FormStep({ settings, brandColor, initialMessage, onBack, onSent }: FormStepProps) {
  const { t } = useTranslation("widget");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [errors, setErrors] = useState<FormErrors>({});

  function validate(): FormErrors {
    const found: FormErrors = {};
    if (settings.nameField === "required" && name.trim() === "") {
      found.name = t("form.errors.name");
    }
    if (!isValidEmail(email)) {
      found.email = t("form.errors.email");
    }
    if (settings.subjectField === "required" && subject.trim() === "") {
      found.subject = t("form.errors.subject");
    }
    if (message.trim() === "") {
      found.message = t("form.errors.message");
    }
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onSent(email.trim());
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <p className="text-[15px] font-semibold">{t("form.title")}</p>
      {settings.nameField !== "hidden" ? (
        <WidgetInput
          label={t("form.name")}
          required={settings.nameField === "required"}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
      ) : null}
      <WidgetInput label={t("form.email")} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={errors.email} />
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
      {settings.attachments ? (
        <button type="button" className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-widget-muted hover:text-widget-text">
          <Paperclip className="size-3.5" aria-hidden="true" />
          {t("form.attach")}
        </button>
      ) : null}
      {settings.spamProtection ? (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-widget-muted">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {t("form.protected")}
        </p>
      ) : null}
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("form.send")}
      </WidgetButton>
    </form>
  );
}
