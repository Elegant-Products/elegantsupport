import { BookOpen, Mail, MessageCircle, Send, UserPen, UserPlus, type LucideIcon } from "lucide-react";
import type { CoreSetupStepId } from "../../shared/types";
import { useCoreSetupStepDone } from "../api/queries";
import type { SetupStep, SetupStepVideo } from "../extensions";

/** The open app's six setup steps. core.tsx registers them; their strings live in setup.json under steps.<id>. */

/** The walkthrough the checklist card offers in its header. */
export const setupTourVideo: SetupStepVideo = { youtubeId: "JMX6u-si3Wg", titleKey: "setup:videos.tour.title" };

function coreStep(id: CoreSetupStepId, icon: LucideIcon, path: string, order: number, video?: SetupStepVideo): SetupStep {
  return {
    id,
    titleKey: `setup:steps.${id}.title`,
    descriptionKey: `setup:steps.${id}.description`,
    path,
    icon,
    order,
    useDone: () => useCoreSetupStepDone(id),
    video,
  };
}

const installWidgetVideo: SetupStepVideo = { youtubeId: "FFMCvw1cy78", titleKey: "setup:videos.installWidget.title" };
const publishArticleVideo: SetupStepVideo = { youtubeId: "8p4KQIlh7_0", titleKey: "setup:videos.publishArticle.title" };

export const coreSetupSteps: SetupStep[] = [
  coreStep("connectEmail", Mail, "/settings/mailboxes", 10),
  coreStep("installWidget", MessageCircle, "/settings/widget", 20, installWidgetVideo),
  coreStep("inviteTeam", UserPlus, "/people/staff/agents", 30),
  coreStep("publishArticle", BookOpen, "/kb/articles/new", 40, publishArticleVideo),
  coreStep("setUpProfile", UserPen, "/settings/profile", 50),
  coreStep("sendFirstReply", Send, "/inbox/new", 60),
];
