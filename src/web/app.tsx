import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from "react-router";
import { ToastProvider } from "./components/toast";
import { GatedShell } from "./shell/gated-shell";
import { InboxPage } from "./screens/inbox/inbox-page";
import { NewConversationPage } from "./screens/inbox/new-conversation-page";
import { TicketLinkPage } from "./screens/inbox/ticket-link-page";
import { CustomersPage } from "./screens/people/customers/customers-page";
import { CustomerPage } from "./screens/people/customers/customer-page";
import { PeopleLayout } from "./screens/people/people-layout";
import { AgentsPage } from "./screens/people/staff/agents-page";
import { RolesPage } from "./screens/people/staff/roles-page";
import { TeamsPage } from "./screens/people/staff/teams-page";
import { KnowledgeBasePage } from "./screens/kb/kb-page";
import { ArticleEditorPage } from "./screens/kb/article-editor";
import { SettingsIndex, SettingsLayout } from "./screens/settings/settings-layout";
import { ConnectFluentCartPage } from "./screens/auth/connect-fluentcart";
import { ConnectSitePage } from "./screens/auth/connect-site";
import { ConnectStorePage } from "./screens/auth/connect-store";
import { SignInPage } from "./screens/auth/sign-in";
import { ForgotPasswordPage } from "./screens/auth/forgot-password";
import { ResetPasswordPage } from "./screens/auth/reset-password";
import { AcceptInvitePage } from "./screens/auth/accept-invite";
import { ConfirmEmailPage } from "./screens/auth/confirm-email";
import { ConfirmMailboxPage } from "./screens/auth/confirm-mailbox";
import { InstallPage } from "./screens/auth/install";
import { ConnectAppPage } from "./screens/auth/connect-app";
import { AccountScreensPage } from "./screens/gallery/account-screens-page";
import { ComponentsPage } from "./screens/gallery/components-page";
import { WidgetDemoPage } from "./screens/gallery/widget-demo";
import { OutboxPage } from "./screens/gallery/outbox-page";
import { NotFoundPage } from "./screens/not-found";
import { RootRouteError, SectionRouteError } from "./screens/route-error";
import { CONNECT_STORE_PATH, getExtraRoutes, getSettingsSections } from "./extensions";
import { PermissionGate } from "./lib/permissions";
import { TrashIndex, TrashLayout } from "./trash/trash-layout";
import { TrashKindPage } from "./trash/trash-kind-page";
import { SectionIndex } from "./components/section-list";
import { devToolsAvailable } from "./lib/dev-tools";
import { usesMockApi } from "./api";
import { WidgetPreviewPage } from "./screens/settings/widget";

/** The pages for developers. The dev outbox also needs the Worker's dev-only endpoint, which exists only under the dev server. */
function devRoutes(): RouteObject[] {
  return [
    { path: "dev/components", element: <ComponentsPage /> },
    { path: "dev/widget", element: <WidgetDemoPage /> },
    { path: "dev/account", element: <AccountScreensPage /> },
    { path: "dev/outbox", element: <OutboxPage /> },
  ];
}

/** The demo's parts that the marketing site frames on their own (embed.ts). Only the demo has them. */
function embedRoutes(): RouteObject[] {
  return [{ path: "/embed/widget", element: <WidgetPreviewPage /> }];
}

function buildRoutes(): RouteObject[] {
  const extraRoutes = getExtraRoutes();

  const shellChildren: RouteObject[] = [
    { index: true, element: <Navigate to="/inbox/unassigned" replace /> },
    { path: "inbox", element: <Navigate to="/inbox/unassigned" replace /> },
    { path: "inbox/new", element: <NewConversationPage /> },
    { path: "inbox/:view/:ticketId?", element: <InboxPage /> },
    { path: "tickets/:ticketId", element: <TicketLinkPage /> },
    {
      path: "people",
      element: <PeopleLayout />,
      children: [
        { index: true, element: <SectionIndex firstSection="/people/customers" /> },
        { path: "customers", element: <CustomersPage /> },
        { path: "customers/:customerId", element: <CustomerPage /> },
        { path: "staff", element: <Navigate to="/people/staff/agents" replace /> },
        { path: "staff/agents", element: <AgentsPage /> },
        { path: "staff/roles", element: <RolesPage /> },
        { path: "staff/teams", element: <TeamsPage /> },
      ],
    },
    { path: "kb", element: <KnowledgeBasePage /> },
    {
      path: "kb/articles/new",
      element: (
        <PermissionGate permission="editKnowledgeBase" otherwise="/kb">
          <ArticleEditorPage />
        </PermissionGate>
      ),
    },
    { path: "kb/articles/:articleId", element: <ArticleEditorPage /> },
    {
      path: "trash",
      element: <TrashLayout />,
      children: [
        { index: true, element: <TrashIndex /> },
        { path: ":kindPath", element: <TrashKindPage /> },
      ],
    },
    {
      path: "settings",
      element: <SettingsLayout />,
      children: [
        { index: true, element: <SettingsIndex /> },
        ...getSettingsSections().map((section) => ({
          path: section.path,
          element: (
            <PermissionGate permission={section.permission} otherwise="/settings">
              {section.element}
            </PermissionGate>
          ),
        })),
      ],
    },
    ...(devToolsAvailable ? devRoutes() : []),
    ...extraRoutes.filter((route) => route.insideShell).map((route) => ({ path: route.path, element: route.element })),
    { path: "*", element: <NotFoundPage /> },
  ];

  const publicRoutes: RouteObject[] = [
    { path: "/sign-in", element: <SignInPage /> },
    { path: "/forgot-password", element: <ForgotPasswordPage /> },
    { path: "/reset-password/:token", element: <ResetPasswordPage /> },
    { path: "/invite/:token", element: <AcceptInvitePage /> },
    { path: "/confirm-email/:token", element: <ConfirmEmailPage /> },
    { path: "/confirm-mailbox/:token", element: <ConfirmMailboxPage /> },
    { path: "/install", element: <InstallPage /> },
    // An app connecting to the MCP server: its sign-in sends the browser here.
    { path: "/connect", element: <ConnectAppPage /> },
    // The WordPress plugin's Connect and Connect FluentCart buttons, and a store's owner coming back from approving FluentCart.
    { path: "/connect-site", element: <ConnectSitePage /> },
    { path: CONNECT_STORE_PATH, element: <ConnectStorePage /> },
    { path: "/connect-fluentcart", element: <ConnectFluentCartPage /> },
    ...extraRoutes.filter((route) => !route.insideShell).map((route) => ({ path: route.path, element: route.element })),
    ...(usesMockApi ? embedRoutes() : []),
    // A page that crashes shows its error inside the shell, so the sidebar and top bar keep working.
    { path: "/", element: <GatedShell />, children: [{ errorElement: <SectionRouteError />, children: shellChildren }] },
  ];

  // Anything the shell's own error element doesn't catch (the shell itself, sign-in) lands here.
  return [{ errorElement: <RootRouteError />, children: publicRoutes }];
}

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
        },
      }),
  );
  const [router] = useState(() => createBrowserRouter(buildRoutes()));

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  );
}
