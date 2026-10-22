import { BookOpen, Mail, MessageCircle, Send, UserPen, UserPlus, type LucideIcon } from "lucide-react";
import type { CoreSetupStepId } from "../../shared/types";
import { useCoreSetupStepDone } from "../api/queries";
import type { SetupStep } from "../extensions";

/** The open app's six setup steps. core.tsx registers them; their strings live in setup.json under steps.<id>. */

function coreStep(id: CoreSetupStepId, icon: LucideIcon, path: string, order: number): SetupStep {
  return {
    id,
    titleKey: `setup:steps.${id}.title`,
    descriptionKey: `setup:steps.${id}.description`,
    path,
    icon,
    order,
    useDone: () => useCoreSetupStepDone(id),
  };
}

export const coreSetupSteps: SetupStep[] = [
  coreStep("connectEmail", Mail, "/settings/mailboxes", 10),
  coreStep("installWidget", MessageCircle, "/settings/widget", 20),
  coreStep("inviteTeam", UserPlus, "/people/staff/agents", 30),
  coreStep("publishArticle", BookOpen, "/kb/articles/new", 40),
  coreStep("setUpProfile", UserPen, "/settings/profile", 50),
  coreStep("sendFirstReply", Send, "/inbox/new", 60),
];
