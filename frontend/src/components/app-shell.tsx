import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Ellipsis,
  FileText,
  Landmark,
  LayoutDashboard,
  LineChart,
  Link2,
  LogOut,
  type LucideIcon,
  Monitor,
  Moon,
  PiggyBank,
  Receipt,
  ShieldCheck,
  Sun,
  Tags,
  Target,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { useState } from "react";
import { api, unwrap } from "@/api/client";
import { meQuery } from "@/api/queries";
import { NotificationBell } from "@/components/notification-bell";
import { Button } from "@/components/ui/button";
import { ToastProvider } from "@/components/ui/toast";
import { disablePushOnLogout } from "@/lib/push";
import { applyTheme, nextTheme, readTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

type NavItem = { to: string; label: string; icon: LucideIcon; exact?: boolean };

/** Everything the desktop sidebar lists, grouped like a source list. */
const SIDEBAR_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Überblick",
    items: [
      { to: "/", label: "Übersicht", icon: LayoutDashboard, exact: true },
      { to: "/transactions", label: "Buchungen", icon: Receipt },
      { to: "/contracts", label: "Verträge", icon: FileText },
    ],
  },
  {
    title: "Planung",
    items: [
      { to: "/budgets", label: "Budgets", icon: PiggyBank },
      { to: "/forecast", label: "Prognose", icon: TrendingUp },
      { to: "/goals", label: "Sparziele", icon: Target },
      { to: "/reports", label: "Berichte", icon: LineChart },
    ],
  },
  {
    title: "Daten",
    items: [
      { to: "/accounts", label: "Konten", icon: Landmark },
      { to: "/bank", label: "Bankverbindungen", icon: Link2 },
      { to: "/import", label: "Import", icon: Upload },
      { to: "/categories", label: "Kategorien & Regeln", icon: Tags },
    ],
  },
  {
    title: "Einstellungen",
    items: [
      { to: "/household", label: "Haushalt", icon: Users },
      { to: "/security", label: "Sicherheit", icon: ShieldCheck },
    ],
  },
];

/** The bottom bar keeps four tabs; "Mehr" collects the rest. */
const TAB_NAV: NavItem[] = [
  { to: "/", label: "Übersicht", icon: LayoutDashboard, exact: true },
  { to: "/transactions", label: "Buchungen", icon: Receipt },
  { to: "/contracts", label: "Verträge", icon: FileText },
  { to: "/more", label: "Mehr", icon: Ellipsis },
];
const MORE_PATHS = [
  "/more",
  "/accounts",
  "/budgets",
  "/forecast",
  "/goals",
  "/reports",
  "/bank",
  "/import",
  "/categories",
  "/household",
  "/security",
];

const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } satisfies Record<Theme, unknown>;
const THEME_LABEL: Record<Theme, string> = {
  system: "Design: System",
  light: "Design: Hell",
  dark: "Design: Dunkel",
};

function isActive(pathname: string, item: NavItem): boolean {
  if (item.to === "/more") return MORE_PATHS.some((path) => pathname.startsWith(path));
  if (item.exact) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export function AppShell() {
  const { data: me } = useSuspenseQuery(meQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [theme, setTheme] = useState<Theme>(readTheme);
  const ThemeIcon = THEME_ICON[theme];

  function toggleTheme() {
    const next = nextTheme(theme);
    applyTheme(next);
    setTheme(next);
  }

  async function logout() {
    if ("serviceWorker" in navigator) {
      // Unsubscribe while the session can still unregister the endpoint. A failure must not keep the
      // member logged in: once unsubscribe() went through, the push service rejects the endpoint and
      // the dispatcher deletes the row on its next send.
      await disablePushOnLogout({
        getRegistration: () => navigator.serviceWorker.getRegistration(),
        unregister: async (endpoint) => {
          unwrap(await api.POST("/api/push/unsubscribe", { body: { endpoint } }));
        },
      }).catch(() => undefined);
    }
    await api.POST("/api/auth/logout");
    queryClient.clear();
    await navigate({ to: "/login" });
  }

  return (
    <ToastProvider>
      <div className="flex min-h-dvh">
        <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r border-glass-border px-3 py-5 md:flex">
          <div className="flex items-center gap-2.5 px-2">
            <span
              className="size-8 shrink-0 rounded-[10px] bg-gradient-to-br from-[#147b78] to-[#0e4d55] shadow-card"
              aria-hidden
            />
            <p className="text-[15px] font-semibold tracking-tight">Orynthia Finance</p>
          </div>
          <nav className="mt-6 flex flex-col gap-5" aria-label="Hauptnavigation">
            {SIDEBAR_SECTIONS.map((section) => (
              <div key={section.title}>
                <p className="px-2.5 pb-1 text-xs font-semibold text-text-muted">{section.title}</p>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((item) => {
                    const active = isActive(pathname, item);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-[10px] px-2.5 py-1.5 text-sm text-text transition-colors hover:bg-surface-muted/70",
                          active && "bg-primary/15 font-medium hover:bg-primary/15",
                        )}
                      >
                        <item.icon
                          className={cn("size-[18px] text-text-muted", active && "text-link")}
                          aria-hidden
                        />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="glass sticky top-0 z-30 flex h-14 items-center justify-between border-b border-glass-border px-4 sm:px-6">
            <p className="truncate text-sm text-text-muted">
              {me?.household_name} · <span className="font-medium text-text">{me?.display_name}</span>
            </p>
            <div className="flex items-center gap-1">
              <NotificationBell />
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                aria-label={THEME_LABEL[theme]}
                title={THEME_LABEL[theme]}
              >
                <ThemeIcon aria-hidden />
              </Button>
              <Button variant="ghost" size="icon" onClick={logout} aria-label="Abmelden" title="Abmelden">
                <LogOut aria-hidden />
              </Button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-32 sm:px-6 md:pt-8 md:pb-10">
            <Outlet />
          </main>

          <nav
            className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 grid grid-cols-4 gap-1 rounded-full border border-glass-border p-1.5 shadow-float md:hidden"
            aria-label="Tabs"
          >
            {TAB_NAV.map((item) => {
              const active = isActive(pathname, item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium text-text-muted transition-colors",
                    active && "bg-primary/15 text-text",
                  )}
                >
                  <item.icon className={cn("size-[22px]", active && "text-link")} aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </ToastProvider>
  );
}
