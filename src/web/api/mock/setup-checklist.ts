import type { CoreSetupStepId, SetupChecklist } from "../../../shared/types";
import { currentAgent, store } from "./store";
import { notTrashed } from "./trash";

/**
 * The first-run checklist. Each step counts as done when the workspace's own
 * data shows it, so a step ticks itself however the agent got there.
 */

/** Email is connected once a mailbox has received forwarded mail. Adding a mailbox alone doesn't count. */
function hasMailboxReceivingMail(): boolean {
  for (const mailbox of store.mailboxes) {
    if (mailbox.forwardingVerified) {
      return true;
    }
  }
  return false;
}

/** The widget is on a site once it is switched on and at least one site may show it. */
function hasWidgetOnASite(): boolean {
  return store.widgetSettings.enabled && store.widgetSettings.allowedDomains.length > 0;
}

/** Anyone besides the signed-in agent, invited or already joined. */
function hasTeammates(): boolean {
  return notTrashed(store.agents).length > 1;
}

function hasPublishedArticle(): boolean {
  for (const article of notTrashed(store.kbArticles)) {
    if (article.status === "published") {
      return true;
    }
  }
  return false;
}

/** The step asks for a photo and a signature, so it's done once the signed-in agent's profile has both. */
function hasSetUpProfile(): boolean {
  const hasPhoto = currentAgent().avatarUrl !== null;
  const hasSignature = store.profile.signature !== "";
  return hasPhoto && hasSignature;
}

/** A reply the signed-in agent sent, on any conversation, including one they started. */
function hasSentAReply(): boolean {
  const myId = currentAgent().id;
  for (const ticket of store.tickets) {
    for (const message of ticket.messages) {
      if (message.kind === "reply" && message.authorId === myId) {
        return true;
      }
    }
  }
  return false;
}

const checks: Array<{ stepId: CoreSetupStepId; isDone: () => boolean }> = [
  { stepId: "connectEmail", isDone: hasMailboxReceivingMail },
  { stepId: "installWidget", isDone: hasWidgetOnASite },
  { stepId: "inviteTeam", isDone: hasTeammates },
  { stepId: "publishArticle", isDone: hasPublishedArticle },
  { stepId: "setUpProfile", isDone: hasSetUpProfile },
  { stepId: "sendFirstReply", isDone: hasSentAReply },
];

export function setupChecklist(): SetupChecklist {
  const completedSteps: CoreSetupStepId[] = [];
  for (const check of checks) {
    if (check.isDone()) {
      completedSteps.push(check.stepId);
    }
  }
  return {
    completedSteps,
    dismissed: store.setupChecklistHiddenBy.includes(currentAgent().id),
  };
}

/** Hides the checklist for the signed-in agent, or shows it again. Other agents keep their own choice. */
export function setSetupChecklistDismissed(dismissed: boolean): SetupChecklist {
  const myId = currentAgent().id;
  const others = store.setupChecklistHiddenBy.filter((agentId) => agentId !== myId);
  if (dismissed) {
    store.setupChecklistHiddenBy = [...others, myId];
  } else {
    store.setupChecklistHiddenBy = others;
  }
  return setupChecklist();
}
