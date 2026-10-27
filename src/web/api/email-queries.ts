import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { Id, SenderDomain } from "../../shared/types";
import { api } from "./index";
import { keys } from "./queries";

/** Email set-up: the inbound domain, confirming each mailbox's support address, its DNS records, and the dev outbox. */

export const emailKeys = {
  inboundSetup: ["inbound-email-setup"] as QueryKey,
  senderDomain: (mailboxId: Id) => ["sender-domain", mailboxId] as QueryKey,
  outbox: ["outbox"] as QueryKey,
};

export const useInboundEmailSetup = () => useQuery({ queryKey: emailKeys.inboundSetup, queryFn: api.getInboundEmailSetup });

export const useSenderDomain = (mailboxId: Id) => useQuery({ queryKey: emailKeys.senderDomain(mailboxId), queryFn: () => api.getSenderDomain(mailboxId) });

/** A fresh confirmation link to the support address. */
export function useResendMailboxConfirmation(mailboxId: Id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.resendMailboxConfirmation(mailboxId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.mailboxes }),
  });
}

/** Checking the records changes the mailbox's sending status, so the mailbox list refreshes too. */
export function useVerifySenderDomain(mailboxId: Id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.verifySenderDomain(mailboxId),
    onSuccess: async (domain: SenderDomain) => {
      queryClient.setQueryData(emailKeys.senderDomain(mailboxId), domain);
      await queryClient.invalidateQueries({ queryKey: keys.mailboxes });
    },
  });
}

export const useOutbox = () => useQuery({ queryKey: emailKeys.outbox, queryFn: api.listOutbox });
