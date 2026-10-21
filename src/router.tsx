/* eslint-disable react-refresh/only-export-components */
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { lazy } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { SignInPage } from "@/features/auth/sign-in-page";
import { ensureAuthenticated } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";

const UsersPage = lazy(() => import("@/features/users/users-page").then((module) => ({ default: module.UsersPage })));
const OrganizationsPage = lazy(() => import("@/features/organizations/organizations-page").then((module) => ({ default: module.OrganizationsPage })));
const DevelopersPage = lazy(() => import("@/features/developers/developers-page").then((module) => ({ default: module.DevelopersPage })));
const TasksPage = lazy(() => import("@/features/tasks/tasks-page").then((module) => ({ default: module.TasksPage })));
const TaskDetailPage = lazy(() => import("@/features/tasks/task-detail-page").then((module) => ({ default: module.TaskDetailPage })));
const TaskGraphEditorPage = lazy(() => import("@/features/tasks/task-graph-editor-page").then((module) => ({ default: module.TaskGraphEditorPage })));
const PromptsPage = lazy(() => import("@/features/prompts/prompts-page").then((module) => ({ default: module.PromptsPage })));
const AnalysisResultsPage = lazy(() => import("@/features/analysis-results/analysis-results-page").then((module) => ({ default: module.AnalysisResultsPage })));

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: () => (
    <main className="wl-centered-state">
      <div className="wl-error-code">404</div>
      <h1>路径未登记</h1>
      <a href="/users" className="wl-inline-link">返回控制台</a>
    </main>
  ),
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  beforeLoad: () => {
    if (useAuthStore.getState().accessToken) throw redirect({ to: "/users" });
  },
  component: SignInPage,
});

const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authenticated",
  beforeLoad: async () => {
    try {
      await ensureAuthenticated();
    } catch {
      throw redirect({ to: "/sign-in" });
    }
  },
  component: AppShell,
});

const indexRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/users" });
  },
});

const usersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/users",
  component: UsersPage,
});
const organizationsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/organizations",
  component: OrganizationsPage,
});
const developersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/developers",
  component: DevelopersPage,
});
const tasksRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/tasks",
  component: TasksPage,
});
const taskDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/tasks/$taskId",
  component: TaskDetailPage,
});
const taskGraphEditorRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/tasks/$taskId/graph",
  component: TaskGraphEditorPage,
});
const promptsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/prompts",
  component: PromptsPage,
});
const analysisResultsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/analysis-results",
  component: AnalysisResultsPage,
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  authenticatedRoute.addChildren([
    indexRoute,
    usersRoute,
    organizationsRoute,
    developersRoute,
    tasksRoute,
    taskDetailRoute,
    taskGraphEditorRoute,
    promptsRoute,
    analysisResultsRoute,
  ]),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
