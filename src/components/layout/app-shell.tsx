import { useMutation } from "@tanstack/react-query";
import { Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Building2,
  ChevronRight,
  CircleUserRound,
  Code2,
  LogOut,
  Menu,
  MessageSquareCode,
  RadioTower,
  Rows3,
  X,
} from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { EnvironmentSwitch } from "@/components/environment-switch";
import { authApi } from "@/lib/api/services";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "../ui/button";
import {
  isTaskGraphEditorPath,
  ShellChromeContext,
  shouldShowShellChrome,
} from "./shell-chrome";

const navigation = [
  { to: "/users" as const, label: "用户管理", code: "USR", icon: CircleUserRound },
  { to: "/organizations" as const, label: "组织管理", code: "ORG", icon: Building2 },
  { to: "/developers" as const, label: "开发者管理", code: "DEV", icon: Code2 },
  { to: "/tasks" as const, label: "任务管理", code: "TSK", icon: Rows3 },
  { to: "/prompts" as const, label: "提示词管理", code: "AIP", icon: MessageSquareCode },
  { to: "/analysis-results" as const, label: "分析结果", code: "AIR", icon: Activity },
];

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [editorPathWithChrome, setEditorPathWithChrome] = useState<string | null>(null);
  const auth = useAuthStore();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isGraphEditor = isTaskGraphEditorPath(pathname);
  const chromeVisible = shouldShowShellChrome(pathname, editorPathWithChrome);
  const shellChrome = useMemo(
    () => ({
      chromeVisible,
      toggleChrome: () => {
        if (isGraphEditor) {
          setEditorPathWithChrome((current) => current === pathname ? null : pathname);
        }
      },
    }),
    [chromeVisible, isGraphEditor, pathname],
  );

  const logout = useMutation({
    mutationFn: async () => {
      if (auth.refreshToken) await authApi.logout(auth.refreshToken);
    },
    onSettled: async (_, error) => {
      auth.clear();
      if (error) toast.warning("远端注销未确认，本地会话已清除");
      await router.navigate({ to: "/sign-in" });
    },
  });

  return (
    <ShellChromeContext.Provider value={shellChrome}>
    <div className={`wl-app ${chromeVisible ? "" : "wl-app--immersive"}`}>
      <aside className={`wl-sidebar ${mobileOpen ? "wl-sidebar--open" : ""}`}>
        <div className="wl-brand">
          <div className="wl-brand__mark"><RadioTower size={24} /></div>
          <div><strong>WAYLINE</strong><span>CONTROL / 01</span></div>
        </div>
        <div className="wl-sidebar__label">NAVIGATION GRID</div>
        <nav className="wl-nav">
          {navigation.map((item, index) => (
            <Link
              key={item.to}
              to={item.to}
              activeProps={{ className: "wl-nav__item wl-nav__item--active" }}
              inactiveProps={{ className: "wl-nav__item" }}
              onClick={() => setMobileOpen(false)}
            >
              <span className="wl-nav__number">0{index + 1}</span>
              <item.icon size={18} />
              <span>{item.label}</span>
              <small>{item.code}</small>
              <ChevronRight className="wl-nav__arrow" size={15} />
            </Link>
          ))}
        </nav>
        <div className="wl-sidebar__status">
          <span><i /> GATEWAY LINK</span>
          <strong>ENCRYPTED</strong>
        </div>
      </aside>

      {mobileOpen ? <button className="wl-mobile-overlay" onClick={() => setMobileOpen(false)} /> : null}

      <div className="wl-workspace">
        <header className="wl-topbar">
          <Button
            className="wl-menu-button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen((value) => !value)}
            aria-label="切换导航"
          >
            {mobileOpen ? <X /> : <Menu />}
          </Button>
          <div className="wl-topbar__channel">
            <div className="wl-topbar__signal"><span /> INTERNAL ADMIN CHANNEL</div>
            <EnvironmentSwitch />
          </div>
          <div className="wl-operator">
            <div className="wl-operator__avatar">{auth.user?.username.slice(0, 2).toUpperCase()}</div>
            <div><strong>{auth.user?.username ?? "ADMIN"}</strong><span>{auth.user?.email}</span></div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
              aria-label="注销"
              title="注销"
            >
              <LogOut size={17} />
            </Button>
          </div>
        </header>
        <RouteContentOutlet />
      </div>
    </div>
    </ShellChromeContext.Provider>
  );
}

export function RouteContentOutlet() {
  return (
    <main className="wl-content">
      <Suspense
        fallback={
          <div className="wl-centered-state">
            <div className="wl-pulse-ring" />
            <p>MODULE LOADING…</p>
          </div>
        }
      >
        <Outlet />
      </Suspense>
    </main>
  );
}
