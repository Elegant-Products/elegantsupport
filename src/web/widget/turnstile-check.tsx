import { useEffect, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TURNSTILE_MESSAGE_KIND, turnstileRetryUrl, type TurnstileFrameMessage } from "../../shared/widget";

/**
 * The spam check (Cloudflare Turnstile) in the widget's form and before it emails a
 * sign-in code. It runs in a frame on the helpdesk's own address, since the widget's page
 * is the customer's site and a Turnstile site key only works on the hostnames it lists.
 * The frame posts each token to this page's origin; this takes messages only from that
 * frame, at the helpdesk's origin. It starts as soon as the form shows, and most visitors
 * pass without seeing it: the frame takes up space only while they have something to do in it.
 */

/** A check that fails is loaded again once by itself, before the customer hears about it. */
const AUTOMATIC_RETRIES = 1;
/** A frame that has said nothing for this long was blocked, or can't reach Cloudflare. */
const NO_ANSWER_MS = 30_000;

interface CheckState {
  /** The newest token, or null while the check runs, after it expired, or when it failed. */
  token: string | null;
  /** Goes up to load a fresh check. */
  round: number;
  failures: number;
  /** Why the last check failed; null when it didn't. */
  errorCode: string | null;
  /** Why the check before this one failed, which the frame's address tells the server. */
  previousErrorCode: string | null;
}

type CheckAction = { type: "token"; token: string | null } | { type: "failed"; errorCode: string } | { type: "restart" };

const FIRST_CHECK: CheckState = { token: null, round: 0, failures: 0, errorCode: null, previousErrorCode: null };

function freshCheck(state: CheckState, errorCode: string | null, failures: number): CheckState {
  return { token: null, round: state.round + 1, failures, errorCode, previousErrorCode: errorCode };
}

function nextCheckState(state: CheckState, action: CheckAction): CheckState {
  if (action.type === "restart") {
    return freshCheck(state, state.errorCode, 0);
  }
  if (action.type === "failed") {
    const failures = state.failures + 1;
    if (failures <= AUTOMATIC_RETRIES) {
      return freshCheck(state, action.errorCode, failures);
    }
    return { ...state, token: null, failures, errorCode: action.errorCode };
  }
  if (action.token === null) {
    return { ...state, token: null };
  }
  return { ...state, token: action.token, failures: 0, errorCode: null };
}

export interface SpamCheck {
  /** The frame's full address; null while spam protection is off. */
  frameUrl: string | null;
  round: number;
  token: string | null;
  /** The form can go: the check passed, or there is none. */
  ready: boolean;
  /** It failed again after trying by itself. */
  failed: boolean;
  onToken: (token: string | null) => void;
  onFailure: (errorCode: string) => void;
  /** Loads a fresh check: after a send, since a token works once, or when the customer tries again. */
  restart: () => void;
}

/** `frameUrl` comes from the widget API's turnstileFrameUrl; null means there is no check. */
export function useSpamCheck(frameUrl: string | null): SpamCheck {
  const [state, dispatch] = useReducer(nextCheckState, FIRST_CHECK);
  let address = frameUrl;
  if (frameUrl !== null && state.previousErrorCode !== null) {
    address = turnstileRetryUrl(frameUrl, state.previousErrorCode);
  }
  return {
    frameUrl: address,
    round: state.round,
    token: state.token,
    ready: frameUrl === null || state.token !== null,
    failed: state.failures > AUTOMATIC_RETRIES,
    onToken: (token) => dispatch({ type: "token", token }),
    onFailure: (errorCode) => dispatch({ type: "failed", errorCode }),
    restart: () => dispatch({ type: "restart" }),
  };
}

function isFrameMessage(data: unknown): data is TurnstileFrameMessage {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const message = data as Partial<TurnstileFrameMessage>;
  const hasToken = typeof message.token === "string" || message.token === null;
  const hasErrorCode = typeof message.errorCode === "string" || message.errorCode === null;
  return message.kind === TURNSTILE_MESSAGE_KIND && hasToken && hasErrorCode && typeof message.visible === "boolean";
}

/** The check's frame, or nothing while spam protection is off. `className` places it while it shows. */
export function TurnstileCheck({ check, className }: { check: SpamCheck; className?: string }) {
  if (check.frameUrl === null) {
    return null;
  }
  return <CheckFrame key={check.round} frameUrl={check.frameUrl} check={check} className={className} />;
}

function CheckFrame({ frameUrl, check, className }: { frameUrl: string; check: SpamCheck; className?: string }) {
  const { t } = useTranslation("widget");
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [visible, setVisible] = useState(false);
  const latestCheck = useRef(check);
  latestCheck.current = check;

  useEffect(() => {
    function fail(errorCode: string) {
      console.warn(`Elegant Support: the spam check failed (${errorCode}).`);
      setVisible(false);
      latestCheck.current.onFailure(errorCode);
    }
    const noAnswer = window.setTimeout(() => fail("no-answer"), NO_ANSWER_MS);
    const frameOrigin = new URL(frameUrl).origin;

    function receive(event: MessageEvent) {
      const fromOurFrame = event.origin === frameOrigin && event.source === frameRef.current?.contentWindow;
      if (!fromOurFrame || !isFrameMessage(event.data)) {
        return;
      }
      window.clearTimeout(noAnswer);
      const { token, visible: hasSomethingToDo, errorCode } = event.data;
      if (errorCode !== null) {
        fail(errorCode);
        return;
      }
      setVisible(hasSomethingToDo);
      latestCheck.current.onToken(token);
    }
    window.addEventListener("message", receive);
    return () => {
      window.clearTimeout(noAnswer);
      window.removeEventListener("message", receive);
    };
  }, [frameUrl]);

  // Turnstile's flexible size: the form's full width (300px at least), 65px high.
  // Out of sight it keeps its size, since browsers slow down a frame without one, but takes no space in the form.
  return (
    <div className={visible ? className : "pointer-events-none absolute w-[300px] opacity-0"}>
      <iframe ref={frameRef} src={frameUrl} title={t("check.frameTitle")} tabIndex={visible ? undefined : -1} className="block h-[65px] w-full border-0" />
    </div>
  );
}
