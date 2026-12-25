import { useEffect, useRef, useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import type { Id, WidgetConversationSummary, WidgetVisitorHistory } from "../../shared/types";
import { cx } from "../lib/cx";
import { formatDate } from "../lib/format";
import { isValidEmail } from "../lib/validation";
import { TurnstileCheck, useSpamCheck } from "./turnstile-check";
import { forgetVisitor, keepVisitorEmail, keepVisitorToken, readVisitorEmail, readVisitorToken } from "./visitor-memory";
import { failureText, WidgetApiError } from "./widget-api";
import type { OpenItem } from "./home-actions";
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
  openItem: OpenItem | null;
  /** Goes up when a conversation changed, so the list loads again. */
  listVersion: number;
  /** Null as the Messages tab, which has no screen before it. */
  onBack: (() => void) | null;
  onOpen: (conversationId: Id) => void;
}

type HistoryState =
  { kind: "loading" } | { kind: "failed"; message: string } | { kind: "signIn"; firstStep: SignInStep } | { kind: "list"; history: WidgetVisitorHistory };

/** A browser nobody has written from yet. */
const NO_HISTORY: WidgetVisitorHistory = { verifiedEmail: null, conversations: [] };

/** The server no longer knows the token (signed out, or a year away): forget it and ask for the email. */
function isUnknownVisitor(failure: unknown): boolean {
  return failure instanceof WidgetApiError && failure.status === 401;
}

export function HistoryStep({ live, brandColor, openChat, openItem, listVersion, onBack, onOpen }: HistoryStepProps) {
  const { t } = useTranslation("widget");
  const isTab = onBack === null;
  const [state, setState] = useState<HistoryState>({ kind: "loading" });

  function signIn(firstStep: SignInStep) {
    setState({ kind: "signIn", firstStep });
  }

  function showSignedOut() {
    if (isTab) {
      setState({ kind: "list", history: NO_HISTORY });
      return;
    }
    signIn({ kind: "email", email: readVisitorEmail(live.embedKey) });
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
          forgetVisitor(live.embedKey);
          showSignedOut();
          return;
        }
        setState({ kind: "failed", message: failureText(failure, t("history.failed")) });
      },
    );
  }

  useEffect(load, [live]);

  /** Loads the list again while it stays on screen; if that fails, the one on screen is still useful. */
  function refresh() {
    const token = readVisitorToken(live.embedKey);
    if (!token || state.kind !== "list") {
      return;
    }
    live.api.listConversations(token).then(
      (history) => setState((current) => (current.kind === "list" ? { kind: "list", history } : current)),
      () => undefined,
    );
  }

  useEffect(refresh, [listVersion]);

  function signOut() {
    const token = readVisitorToken(live.embedKey);
    forgetVisitor(live.embedKey);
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
      {state.kind === "signIn" ? (
        <SignIn live={live} brandColor={brandColor} firstStep={state.firstStep} onSignedIn={(history) => setState({ kind: "list", history })} />
      ) : null}
      {state.kind === "list" ? (
        <ConversationList
          history={state.history}
          openChat={openChat}
          openItem={openItem}
          showTitle={!isTab}
          brandColor={brandColor}
          onOpen={onOpen}
          knownEmail={readVisitorEmail(live.embedKey)}
          onSignIn={signIn}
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
  openItem: OpenItem | null;
  showTitle: boolean;
  brandColor: string;
  onOpen: (conversationId: Id) => void;
  /** The email the visitor last typed; empty when there's none. */
  knownEmail: string;
  onSignIn: (firstStep: SignInStep) => void;
  onSignOut: () => void;
}

function ConversationList({ history, openChat, openItem, showTitle, brandColor, onOpen, knownEmail, onSignIn, onSignOut }: ConversationListProps) {
  const { t } = useTranslation("widget");
  const conversations = history.conversations.filter((conversation) => conversation.id !== openChat.conversationId);
  const isEmpty = conversations.length === 0 && !openChat.started;
  return (
    <>
      {showTitle ? <p className="text-[18px] font-semibold">{t("history.title")}</p> : null}
      {isEmpty ? <p className="text-[14px] text-widget-muted">{t("history.empty")}</p> : null}
      <div className="flex flex-col gap-1.5">
        {conversations.map((conversation) => (
          <ConversationRow
            key={conversation.id}
            conversation={conversation}
            isOpen={openItem?.kind === "conversation" && openItem.id === conversation.id}
            onOpen={onOpen}
          />
        ))}
      </div>
      {history.verifiedEmail ? (
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-widget-muted">
          {t("history.signedInAs", { email: history.verifiedEmail })}
          <WidgetButton brandColor={brandColor} variant="link" onClick={onSignOut}>
            {t("history.signOut")}
          </WidgetButton>
        </p>
      ) : (
        <ConfirmEmailCard brandColor={brandColor} knownEmail={knownEmail} onSignIn={onSignIn} />
      )}
    </>
  );
}

interface ConfirmEmailCardProps {
  brandColor: string;
  knownEmail: string;
  onSignIn: (firstStep: SignInStep) => void;
}

/** Offers the conversations from email and other devices: one press sends the code to the address we know, or asks for one. */
function ConfirmEmailCard({ brandColor, knownEmail, onSignIn }: ConfirmEmailCardProps) {
  const { t } = useTranslation("widget");
  const askForEmail = () => onSignIn({ kind: "email", email: "" });
  if (knownEmail === "") {
    return (
      <div className="flex flex-col items-start gap-1 rounded-xl bg-widget-sunken px-3 py-2.5">
        <p className="text-[13px] text-widget-muted">{t("history.confirmPrompt")}</p>
        <WidgetButton brandColor={brandColor} variant="link" onClick={askForEmail}>
          {t("history.confirm")}
        </WidgetButton>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1 rounded-xl bg-widget-sunken px-3 py-2.5">
      <p className="max-w-full text-[13px] break-words text-widget-muted">{t("history.olderPrompt", { email: knownEmail })}</p>
      <div className="flex flex-wrap gap-x-4">
        <WidgetButton brandColor={brandColor} variant="link" onClick={() => onSignIn({ kind: "sending", email: knownEmail })}>
          {t("history.sendCode")}
        </WidgetButton>
        <button type="button" onClick={askForEmail} className="h-8 text-[13px] font-medium text-widget-muted hover:text-widget-text">
          {t("history.otherEmail")}
        </button>
      </div>
    </div>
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

interface ConversationRowProps {
  conversation: WidgetConversationSummary;
  /** Open beside the list. */
  isOpen: boolean;
  onOpen: (conversationId: Id) => void;
}

function ConversationRow({ conversation, isOpen, onOpen }: ConversationRowProps) {
  const { t } = useTranslation("widget");
  return (
    <button
      type="button"
      onClick={() => onOpen(conversation.id)}
      aria-current={isOpen ? "true" : undefined}
      className={cx(
        "flex items-center gap-2 rounded-xl border border-widget-line px-3 py-2.5 text-left text-[14px] hover:bg-widget-sunken",
        isOpen && "bg-widget-sunken",
      )}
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

/** Typing the address, sending it a code (straight away when the address is known), then typing the code. */
type SignInStep = { kind: "email"; email: string } | { kind: "sending"; email: string } | { kind: "code"; email: string };

interface SignInProps {
  live: LiveWidget;
  brandColor: string;
  firstStep: SignInStep;
  onSignedIn: (history: WidgetVisitorHistory) => void;
}

function SignIn({ live, brandColor, firstStep, onSignedIn }: SignInProps) {
  const [step, setStep] = useState<SignInStep>(firstStep);
  const { email } = step;
  const askForAnotherEmail = () => setStep({ kind: "email", email: "" });

  if (step.kind === "email") {
    return <EmailForm brandColor={brandColor} knownEmail={email} onSubmit={(typed) => setStep({ kind: "sending", email: typed })} />;
  }
  if (step.kind === "sending") {
    return <SendCode live={live} brandColor={brandColor} email={email} onSent={() => setStep({ kind: "code", email })} onOtherEmail={askForAnotherEmail} />;
  }
  return <CodeForm live={live} brandColor={brandColor} email={email} onSignedIn={onSignedIn} onOtherEmail={askForAnotherEmail} />;
}

function EmailForm({ brandColor, knownEmail, onSubmit }: { brandColor: string; knownEmail: string; onSubmit: (email: string) => void }) {
  const { t } = useTranslation("widget");
  const [email, setEmail] = useState(knownEmail);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError(t("form.errors.email"));
      return;
    }
    onSubmit(email.trim());
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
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
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("history.sendCode")}
      </WidgetButton>
    </form>
  );
}

interface SendCodeProps {
  live: LiveWidget;
  brandColor: string;
  email: string;
  onSent: () => void;
  onOtherEmail: () => void;
}

/** Sends the code by itself, as soon as the spam check passes. */
function SendCode({ live, brandColor, email, onSent, onOtherEmail }: SendCodeProps) {
  const { t } = useTranslation("widget");
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const check = useSpamCheck(live.turnstileFrameUrl);
  const problem = check.failed ? t("check.failed") : error;

  async function send() {
    sending.current = true;
    try {
      const visitorToken = readVisitorToken(live.embedKey);
      const sent = await live.api.requestVisitorCode({ embedKey: live.embedKey, email, turnstileToken: check.token, visitorToken });
      keepVisitorToken(live.embedKey, sent.visitorToken);
      keepVisitorEmail(live.embedKey, email);
      onSent();
    } catch (failure) {
      setError(failureText(failure, t("history.codeFailed")));
    }
  }

  useEffect(() => {
    if (check.ready && error === null && !sending.current) {
      void send();
    }
  }, [check.ready, error]);

  function tryAgain() {
    // The token was spent on this try, or refused: the next try needs a fresh one.
    check.restart();
    sending.current = false;
    setError(null);
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[18px] font-semibold">{t("history.signInTitle")}</p>
      {problem === null ? (
        <p role="status" className="flex items-center gap-2 text-[14px] break-words text-widget-muted">
          <WidgetSpinner />
          {t("history.sendingCode", { email })}
        </p>
      ) : (
        <WidgetFailure message={problem} brandColor={brandColor} onRetry={tryAgain} />
      )}
      <TurnstileCheck check={check} className="w-full" />
      <WidgetButton brandColor={brandColor} variant="link" onClick={onOtherEmail}>
        {t("history.otherEmail")}
      </WidgetButton>
    </div>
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
      <WidgetButton brandColor={brandColor} variant="link" className="self-start" onClick={onOtherEmail}>
        {t("history.otherEmail")}
      </WidgetButton>
    </form>
  );
}
