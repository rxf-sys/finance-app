import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ChartCandlestick,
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
  Scissors,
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
      { to: "/depot", label: "Depot", icon: ChartCandlestick },
      { to: "/savings", label: "Sparpotenzial", icon: Scissors },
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
  "/depot",
  "/savings",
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
        <aside className="glass sticky top-2.5 m-2.5 mr-0 hidden h-[calc(100dvh-20px)] w-60 shrink-0 flex-col overflow-y-auto rounded-[18px] p-2.5 md:flex">
          <div className="flex items-center gap-2.5 px-2 pt-1.5">
            <span
              className="size-7 shrink-0 rounded-[8px] bg-gradient-to-br from-[#147b78] to-[#0e4d55]"
              aria-hidden
            />
            <p className="text-[15px] font-semibold">Orynthia Finance</p>
          </div>
          <nav className="mt-2 flex flex-col" aria-label="Hauptnavigation">
            {SIDEBAR_SECTIONS.map((section) => (
              <div key={section.title}>
                <p className="mt-4 mb-1 px-2 text-[13px] font-bold text-text-muted">{section.title}</p>
                <div className="flex flex-col gap-px">
                  {section.items.map((item) => {
                    const active = isActive(pathname, item);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-9 items-center gap-2.5 rounded-lg px-2 text-[15px] font-[510] text-text transition-colors hover:bg-selection",
                          active && "bg-selection",
                        )}
                      >
                        <item.icon className="size-5 shrink-0 text-link" aria-hidden />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-auto flex items-center gap-2.5 px-2 pt-4 pb-1">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-on-primary"
              aria-hidden
            >
              {me?.display_name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-semibold">{me?.display_name}</span>
              <span className="block truncate text-xs text-text-muted">{me?.household_name}</span>
            </span>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="pointer-events-none sticky top-0 z-30 flex justify-end px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 md:pt-4">
            <div
              role="toolbar"
              aria-label="Konto"
              className="glass-control pointer-events-auto flex items-center gap-0.5 rounded-full p-1 [&_button]:rounded-full [&_button:hover]:bg-selection"
            >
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

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-2 pb-32 sm:px-6 md:pb-10">
            <Outlet />
          </main>

          <nav
            className="glass-control fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-1/2 z-30 grid h-[62px] w-[min(360px,calc(100vw-32px))] -translate-x-1/2 grid-cols-4 rounded-full p-1 md:hidden"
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
                    "flex h-[54px] flex-col items-center justify-center gap-[3px] rounded-full text-[10px] leading-3 font-[590] text-text transition-colors",
                    active && "bg-selection",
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
