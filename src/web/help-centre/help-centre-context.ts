import { useOutletContext } from "react-router";
import type { HelpCentreSite } from "../../shared/types";

/** What every help-centre page gets from the layout around it. */
export interface HelpCentreContext {
  site: HelpCentreSite;
  /** Opens the widget's contact form, with the message started, e.g. with what the customer searched for. */
  openContact: (message: string) => void;
}

export function useHelpCentre(): HelpCentreContext {
  return useOutletContext<HelpCentreContext>();
}
