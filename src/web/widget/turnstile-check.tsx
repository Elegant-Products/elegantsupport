import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TURNSTILE_MESSAGE_KIND, type TurnstileFrameMessage } from "../../shared/widget";

/**
 * The spam check (Cloudflare Turnstile) in the widget's contact form and before a
 * chat starts. It runs in a frame on the helpdesk's own address, since the widget's
 * page is the customer's site and a Turnstile site key only works on the hostnames it
 * lists. The frame posts each token to this page's origin; this takes messages only
 * from that frame, at the helpdesk's origin. Most visitors pass without seeing it: the
 * frame takes up space only while they have something to do in it.
 */

export interface TurnstileToken {
  /** The newest token, or null while the check runs, after it expired, or when it failed. */
  token: string | null;
  /** Bumped by renew(), to load a fresh check. */
  round: number;
  setToken: (token: string | null) => void;
  /** A token works once: after a send, load a fresh check before the next one. */
  renew: () => void;
}

export function useTurnstileToken(): TurnstileToken {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  function renew() {
    setToken(null);
    setRound((current) => current + 1);
  }

  return { token, round, setToken, renew };
}

function isFrameMessage(data: unknown): data is TurnstileFrameMessage {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const message = data as Partial<TurnstileFrameMessage>;
  const hasToken = typeof message.token === "string" || message.token === null;
  return message.kind === TURNSTILE_MESSAGE_KIND && hasToken && typeof message.visible === "boolean";
}

interface TurnstileCheckProps {
  /** The frame's full address, from the widget API's turnstileFrameUrl. */
  frameUrl: string;
  check: TurnstileToken;
  /** Where the check sits, while it shows. */
  className?: string;
}

export function TurnstileCheck({ frameUrl, check, className }: TurnstileCheckProps) {
  const { t } = useTranslation("widget");
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [visible, setVisible] = useState(false);
  const { setToken, round } = check;

  // A fresh check starts out of sight.
  useEffect(() => setVisible(false), [round]);

  useEffect(() => {
    const frameOrigin = new URL(frameUrl).origin;
    function receive(event: MessageEvent) {
      const fromOurFrame = event.origin === frameOrigin && event.source === frameRef.current?.contentWindow;
      if (fromOurFrame && isFrameMessage(event.data)) {
        setToken(event.data.token);
        setVisible(event.data.visible);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [frameUrl, setToken]);

  // Turnstile's flexible size: the form's full width (300px at least), 65px high.
  // Out of sight it keeps its size, since browsers slow down a frame without one, but takes no space in the form.
  return (
    <div className={visible ? className : "pointer-events-none absolute w-[300px] opacity-0"}>
      <iframe
        key={round}
        ref={frameRef}
        src={frameUrl}
        title={t("check.frameTitle")}
        tabIndex={visible ? undefined : -1}
        className="block h-[65px] w-full border-0"
      />
    </div>
  );
}
