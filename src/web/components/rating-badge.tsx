import { useTranslation } from "react-i18next";
import { Frown, Meh, Smile, type LucideIcon } from "lucide-react";
import type { SatisfactionScore } from "../../shared/types";
import { Badge, type BadgeTone } from "./badges";

/** The face for each satisfaction score. The widget's rating buttons use the same ones. */
export const scoreIcons: Record<SatisfactionScore, LucideIcon> = { good: Smile, okay: Meh, bad: Frown };

const scoreTones: Record<SatisfactionScore, BadgeTone> = { good: "success", okay: "warn", bad: "danger" };

/** A customer's satisfaction rating: Good, Okay or Bad, with its face. */
export function RatingBadge({ score }: { score: SatisfactionScore }) {
  const { t } = useTranslation("satisfaction");
  const Icon = scoreIcons[score];
  return (
    <Badge tone={scoreTones[score]}>
      <Icon className="size-3.5" aria-hidden="true" />
      {t(`scores.${score}`)}
    </Badge>
  );
}
