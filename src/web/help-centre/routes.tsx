import type { RouteObject } from "react-router";
import { HelpCentreArticlePage } from "./article-page";
import { HelpCentreCollectionPage } from "./collection-page";
import { HelpCentreHomePage } from "./home-page";
import { HelpCentreLayout } from "./help-centre-layout";
import { HelpCentreNotFound } from "./not-found-page";
import { HELP_CENTRE_ROUTE } from "./paths";
import { HelpCentreSearchPage } from "./search-page";

/** The public help centre's pages, outside the agent shell. Their paths match helpCentrePaths. */
export const helpCentreRoute: RouteObject = {
  path: HELP_CENTRE_ROUTE,
  element: <HelpCentreLayout />,
  children: [
    { index: true, element: <HelpCentreHomePage /> },
    { path: "collections/:slug", element: <HelpCentreCollectionPage /> },
    { path: "articles/:slug", element: <HelpCentreArticlePage /> },
    { path: "search", element: <HelpCentreSearchPage /> },
    { path: "*", element: <HelpCentreNotFound /> },
  ],
};
