import { useEffect, useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import type { Id, WidgetConversationSummary, WidgetVisitorHistory } from "../../shared/types";
import { cx } from "../lib/cx";
import { formatDate } from "../lib/format";
import { isValidEmail } from "../lib/validation";
import { TurnstileCheck, useTurnstileToken } from "./turnstile-check";
import { forgetVisitorToken, keepVisitorToken, readVisitorToken } from "./visitor-token";
import { failureText, WidgetApiError } from "./widget-api";
import type { HeldChat } from "./use-held-chat";
import type { LiveWidget } from "./widget-source";
import { WidgetBackButton, WidgetButton, WidgetFailure, WidgetInput, WidgetSpinner } from "./widget-ui";

/**
 * A returning visitor's conversations: the ones this browser started, and once they've
 * typed the code emailed to their address, every one of that address. Without a
 * visitor token yet, it opens on the email step; as a tab, on an empty list that offers it.
 */

interface HistoryStepProps {
  live: LiveWidget;
  brandColor: string;
  /** The chat this widget has open: its own card shows it, so the list leaves it out. */
  openChat: HeldChat;
  /** Null as the Messages tab, which has no screen before it. */
  onBack: (() => void) | null;
  onOpen: (conversationId: Id) => void;
}

type HistoryState = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "signIn" } | { kind: "list"; history: WidgetVisitorHistory };

/** A browser nobody has written from yet. */
const NO_HISTORY: WidgetVisitorHistory = { verifiedEmail: null, conversations: [] };

/** The server no longer knows the token (signed out, or a year away): forget it and ask for the email. */
function isUnknownVisitor(failure: unknown): boolean {
  return failure instanceof WidgetApiError && failure.status === 401;
}

export function HistoryStep({ live, brandColor, openChat, onBack, onOpen }: HistoryStepProps) {
  const { t } = useTranslation("widget");
  const isTab = onBack === null;
  const [state, setState] = useState<HistoryState>({ kind: "loading" });

  function showSignedOut() {
    setState(isTab ? { kind: "list", history: NO_HISTORY } : { kind: "signIn" });
  }

  function load() {
    const token = readVisitorToken(live.embedKey);
    if (!token) {
      showSignedOut();
      return;
    }
    setState({ kind: "loading" });
    live.api.listConversations(token).then(
      (history) => setState({ kind: "list", history }),
      (failure) => {
        if (isUnknownVisitor(failure)) {
          forgetVisitorToken(live.embedKey);
          showSignedOut();
          return;
        }
        setState({ kind: "failed", message: failureText(failure, t("history.failed")) });
      },
    );
  }

  useEffect(load, [live]);

  function signOut() {
    const token = readVisitorToken(live.embedKey);
    forgetVisitorToken(live.embedKey);
    if (token) {
      live.api.signOutVisitor(token).catch(() => undefined);
    }
    showSignedOut();
  }

  let goBack = onBack;
  if (isTab && state.kind === "signIn") {
    goBack = load;
  }

  return (
    <div className={cx("flex flex-col gap-3", !isTab && "p-[18px]")}>
      {goBack ? <WidgetBackButton onBack={goBack} /> : null}
      {state.kind === "loading" ? (
        <p className="flex items-center gap-2 text-[14px] text-widget-muted">
          <WidgetSpinner />
          {t("history.loading")}
        </p>
      ) : null}
      {state.kind === "failed" ? <WidgetFailure message={state.message} brandColor={brandColor} onRetry={load} /> : null}
      {state.kind === "signIn" ? <SignIn live={live} brandColor={brandColor} onSignedIn={(history) => setState({ kind: "list", history })} /> : null}
      {state.kind === "list" ? (
        <ConversationList
          history={state.history}
          openChat={openChat}
          showTitle={!isTab}
          brandColor={brandColor}
          onOpen={onOpen}
          onConfirmEmail={() => setState({ kind: "signIn" })}
          onSignOut={signOut}
        />
      ) : null}
    </div>
  );
}

// ---------- The list ----------

interface ConversationListProps {
  history: WidgetVisitorHistory;
  openChat: HeldChat;
  showTitle: boolean;
  brandColor: string;
  onOpen: (conversationId: Id) => void;
  onConfirmEmail: () => void;
  onSignOut: () => void;
}

function ConversationList({ history, openChat, showTitle, brandColor, onOpen, onConfirmEmail, onSignOut }: ConversationListProps) {
  const { t } = useTranslation("widget");
  const conversations = history.conversations.filter((conversation) => conversation.id !== openChat.conversationId);
  const isEmpty = conversations.length === 0 && !openChat.started;
  return (
    <>
      {showTitle ? <p className="text-[18px] font-semibold">{t("history.title")}</p> : null}
      {isEmpty ? <p className="text-[14px] text-widget-muted">{t("history.empty")}</p> : null}
      <div className="flex flex-col gap-1.5">
        {conversations.map((conversation) => (
          <ConversationRow key={conversation.id} conversation={conversation} onOpen={onOpen} />
        ))}
      </div>
      {history.verifiedEmail ? (
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-widget-muted">
          {t("history.signedInAs", { email: history.verifiedEmail })}
          <WidgetButton brandColor={brandColor} variant="plain" className="px-0 text-[13px]" onClick={onSignOut}>
            {t("history.signOut")}
          </WidgetButton>
        </p>
      ) : (
        <div className="flex flex-col items-start gap-1 rounded-xl bg-widget-sunken px-3 py-2.5">
          <p className="text-[13px] text-widget-muted">{t("history.confirmPrompt")}</p>
          <WidgetButton brandColor={brandColor} variant="plain" className="px-0 text-[13px]" onClick={onConfirmEmail}>
            {t("history.confirm")}
          </WidgetButton>
        </div>
      )}
    </>
  );
}

/** "Chat · Closed · 12 Dec 2026". */
function rowDetails(conversation: WidgetConversationSummary, t: TFunction<"widget">): string {
  const parts = [t(`history.channel.${conversation.channel}`)];
  if (conversation.chatOpen) {
    parts.push(t("history.chatOpen"));
  } else if (conversation.closed) {
    parts.push(t("history.closed"));
  }
  parts.push(formatDate(conversation.lastMessageAt));
  return parts.join(" · ");
}

function ConversationRow({ conversation, onOpen }: { conversation: WidgetConversationSummary; onOpen: (conversationId: Id) => void }) {
  const { t } = useTranslation("widget");
  return (
    <button
      type="button"
      onClick={() => onOpen(conversation.id)}
      className="flex items-center gap-2 rounded-xl border border-widget-line px-3 py-2.5 text-left text-[14px] hover:bg-widget-sunken"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-medium">{conversation.subject}</span>
        <span className="truncate text-[13px] text-widget-muted">{conversation.preview}</span>
        <span className="text-xs text-widget-muted">{rowDetails(conversation, t)}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
    </button>
  );
}

// ---------- Confirming an email with a code ----------

function SignIn({ live, brandColor, onSignedIn }: { live: LiveWidget; brandColor: string; onSignedIn: (history: WidgetVisitorHistory) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  if (sentTo === null) {
    return <EmailForm live={live} brandColor={brandColor} onSent={setSentTo} />;
  }
  return <CodeForm live={live} brandColor={brandColor} email={sentTo} onSignedIn={onSignedIn} onOtherEmail={() => setSentTo(null)} />;
}

function EmailForm({ live, brandColor, onSent }: { live: LiveWidget; brandColor: string; onSent: (email: string) => void }) {
  const { t } = useTranslation("widget");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const turnstile = useTurnstileToken();
  const frameUrl = live.turnstileFrameUrl;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError(t("form.errors.email"));
      return;
    }
    if (frameUrl && !turnstile.token) {
      setError(t("check.waiting"));
      return;
    }
    setError(null);
    setSending(true);
    try {
      const visitorToken = readVisitorToken(live.embedKey);
      const sent = await live.api.requestVisitorCode({ embedKey: live.embedKey, email: email.trim(), turnstileToken: turnstile.token, visitorToken });
      keepVisitorToken(live.embedKey, sent.visitorToken);
      onSent(email.trim());
    } catch (failure) {
      setError(failureText(failure, t("history.codeFailed")));
      setSending(false);
      // The token was spent on this try, or refused: the next try needs a fresh one.
      if (frameUrl) {
        turnstile.renew();
      }
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <p className="text-[18px] font-semibold">{t("history.signInTitle")}</p>
      <p className="text-[14px] text-widget-muted">{t("history.signInBody")}</p>
      <WidgetInput
        label={t("form.email")}
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={error}
      />
      {frameUrl ? <TurnstileCheck frameUrl={frameUrl} check={turnstile} /> : null}
      <WidgetButton type="submit" brandColor={brandColor} loading={sending}>
        {t("history.sendCode")}
      </WidgetButton>
    </form>
  );
}

interface CodeFormProps {
  live: LiveWidget;
  brandColor: string;
  email: string;
  onSignedIn: (history: WidgetVisitorHistory) => void;
  onOtherEmail: () => void;
}

function CodeForm({ live, brandColor, email, onSignedIn, onOtherEmail }: CodeFormProps) {
  const { t } = useTranslation("widget");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const token = readVisitorToken(live.embedKey);
    if (!token) {
      onOtherEmail();
      return;
    }
    setError(null);
    setChecking(true);
    try {
      onSignedIn(await live.api.verifyVisitorCode(token, code));
    } catch (failure) {
      setError(failureText(failure, t("history.verifyFailed")));
      setChecking(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <p className="text-[18px] font-semibold">{t("history.codeTitle")}</p>
      <p className="text-[14px] text-widget-muted">{t("history.codeBody", { email })}</p>
      <WidgetInput
        label={t("history.codeLabel")}
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        error={error}
      />
      <WidgetButton type="submit" brandColor={brandColor} loading={checking}>
        {t("history.verify")}
      </WidgetButton>
      <WidgetButton brandColor={brandColor} variant="plain" className="self-start px-0 text-[13px]" onClick={onOtherEmail}>
        {t("history.otherEmail")}
      </WidgetButton>
    </form>
  );
}
