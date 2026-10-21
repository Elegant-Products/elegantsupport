import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from "react-router";
import { ToastProvider } from "./components/toast";
import { getExtraRoutes, getSettingsSections } from "./extensions";
import { AppShell } from "./shell/app-shell";
import { InboxPage } from "./screens/inbox/inbox-page";
import { CustomersPage } from "./screens/customers/customers-page";
import { CustomerPage } from "./screens/customers/customer-page";
import { KnowledgeBasePage } from "./screens/kb/kb-page";
import { ArticleEditorPage } from "./screens/kb/article-editor";
import { SettingsLayout } from "./screens/settings/settings-layout";
import { SignInPage } from "./screens/auth/sign-in";
import { ComponentsPage } from "./screens/gallery/components-page";
import { WidgetDemoPage } from "./screens/gallery/widget-demo";
import { NotFoundPage } from "./screens/not-found";

function buildRoutes(): RouteObject[] {
  const extraRoutes = getExtraRoutes();
  const firstSettingsSection = getSettingsSections()[0]?.path ?? "workspace";

  const shellChildren: RouteObject[] = [
    { index: true, element: <Navigate to="/inbox/unassigned" replace /> },
    { path: "inbox", element: <Navigate to="/inbox/unassigned" replace /> },
    { path: "inbox/:view/:ticketId?", element: <InboxPage /> },
    { path: "customers", element: <CustomersPage /> },
    { path: "customers/:customerId", element: <CustomerPage /> },
    { path: "kb", element: <KnowledgeBasePage /> },
    { path: "kb/articles/new", element: <ArticleEditorPage /> },
    { path: "kb/articles/:articleId", element: <ArticleEditorPage /> },
    {
      path: "settings",
      element: <SettingsLayout />,
      children: [
        { index: true, element: <Navigate to={`/settings/${firstSettingsSection}`} replace /> },
        ...getSettingsSections().map((section) => ({ path: section.path, element: section.element })),
      ],
    },
    { path: "dev/components", element: <ComponentsPage /> },
    { path: "dev/widget", element: <WidgetDemoPage /> },
    ...extraRoutes.filter((route) => route.insideShell).map((route) => ({ path: route.path, element: route.element })),
    { path: "*", element: <NotFoundPage /> },
  ];

  return [
    { path: "/sign-in", element: <SignInPage /> },
    ...extraRoutes.filter((route) => !route.insideShell).map((route) => ({ path: route.path, element: route.element })),
    { path: "/", element: <AppShell />, children: shellChildren },
  ];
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
