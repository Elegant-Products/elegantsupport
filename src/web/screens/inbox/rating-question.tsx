import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "../../../shared/types";
import { ratingOf } from "../../../shared/satisfaction";
import { useSatisfactionSettings } from "../../api/queries";
import { Button } from "../../components/button";
import { Modal } from "../../components/modal";

/**
 * "Send a satisfaction request?", asked whenever an agent closes tickets: the header's
 * Close and its shortcut, the Status dropdown, Send and close, and the bulk bar. They all
 * wait for the answer here before they close anything.
 */

/** "keepOpen" is the dialog dismissed: nothing is closed. */
export type RatingAnswer = "send" | "dontSend" | "keepOpen";

type AskAboutRating = (ticketCount: number) => Promise<RatingAnswer>;

const RatingQuestionContext = createContext<AskAboutRating | null>(null);

export function RatingQuestionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("satisfaction");
  const settings = useSatisfactionSettings();
  const ratingsAreOff = settings.data?.enabled === false;
  const [ticketCount, setTicketCount] = useState<number | null>(null);
  const resolveAnswer = useRef<((answer: RatingAnswer) => void) | null>(null);

  const ask = useCallback<AskAboutRating>(
    async (count) => {
      // With ratings off nothing is ever sent, so there's nothing to decide.
      if (ratingsAreOff) {
        return "send";
      }
      setTicketCount(count);
      return new Promise((resolve) => {
        resolveAnswer.current = resolve;
      });
    },
    [ratingsAreOff],
  );

  function answer(choice: RatingAnswer) {
    setTicketCount(null);
    resolveAnswer.current?.(choice);
    resolveAnswer.current = null;
  }

  return (
    <RatingQuestionContext.Provider value={ask}>
      {children}
      <Modal
        open={ticketCount !== null}
        onClose={() => answer("keepOpen")}
        title={t("ask.title")}
        description={t("ask.body", { count: ticketCount ?? 1 })}
        footer={
          <>
            <Button onClick={() => answer("dontSend")}>{t("ask.dontSend")}</Button>
            <Button variant="primary" onClick={() => answer("send")}>
              {t("ask.send")}
            </Button>
          </>
        }
      />
    </RatingQuestionContext.Provider>
  );
}

export function useRatingQuestion(): AskAboutRating {
  const ask = useContext(RatingQuestionContext);
  if (!ask) {
    throw new Error("useRatingQuestion needs a RatingQuestionProvider above it.");
  }
  return ask;
}

/** Whether closing the ticket could email its customer: it isn't closed yet, somebody replied, and it isn't rated. The server has the last word. */
export function closingCanAskForRating(ticket: Ticket, isSendingReply = false): boolean {
  if (ticket.status === "closed" || ratingOf(ticket.messages) !== null) {
    return false;
  }
  return isSendingReply || ticket.messages.some((message) => message.kind === "reply" && message.authorId !== "automation");
}
