import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ChartCandlestick,
  ChevronRight,
  Landmark,
  LineChart,
  Link2,
  type LucideIcon,
  PiggyBank,
  Scissors,
  ShieldCheck,
  Tags,
  Target,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { meQuery } from "@/api/queries";

type Item = { to: string; label: string; description: string; icon: LucideIcon };

/** Grouped like an iOS settings screen; the order follows the desktop sidebar. */
const GROUPS: Item[][] = [
  [
    { to: "/budgets", label: "Budgets", description: "Monatslimits je Kategorie", icon: PiggyBank },
    { to: "/forecast", label: "Prognose", description: "Kontostand der nächsten Monate", icon: TrendingUp },
    { to: "/goals", label: "Sparziele", description: "Rücklagen und Fortschritt", icon: Target },
    { to: "/depot", label: "Depot", description: "Aktien, ETFs und Krypto", icon: ChartCandlestick },
    { to: "/savings", label: "Sparpotenzial", description: "Abos, Preise, teure Kategorien", icon: Scissors },
    { to: "/reports", label: "Berichte", description: "Jahresübersicht und Export", icon: LineChart },
  ],
  [
    { to: "/accounts", label: "Konten", description: "Konten und Kontostände", icon: Landmark },
    {
      to: "/bank",
      label: "Bankverbindungen",
      description: "Konten per Bankabruf aktuell halten",
      icon: Link2,
    },
    { to: "/import", label: "Import", description: "Kontoauszug als CSV einlesen", icon: Upload },
    {
      to: "/categories",
      label: "Kategorien & Regeln",
      description: "Kategorien ordnen, Regeln anlegen",
      icon: Tags,
    },
  ],
  [
    { to: "/household", label: "Haushalt", description: "Mitglieder und Einladungen", icon: Users },
    {
      to: "/security",
      label: "Sicherheit",
      description: "Passkeys, Zwei-Faktor-Code und Push",
      icon: ShieldCheck,
    },
  ],
];

const ROW = "flex min-h-[52px] items-center gap-3 pl-4 transition-colors hover:bg-selection";
const ROW_BODY =
  "flex min-h-[inherit] flex-1 items-center gap-3 border-b border-border py-2.5 pr-4 group-last:border-b-0";

export function MorePage() {
  const { data: me } = useSuspenseQuery(meQuery);
  return (
    <div className="space-y-6">
      <h1 className="text-[34px] leading-[41px] font-bold">Mehr</h1>

      {me && (
        <Link
          to="/household"
          className="flex items-center gap-4 rounded-3xl bg-surface p-4 shadow-card hover:bg-selection"
        >
          <span
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#147b78] to-[#0e4d55] text-xl font-semibold text-white"
            aria-hidden
          >
            {me.display_name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[20px] leading-[25px] font-semibold">{me.display_name}</span>
            <span className="block truncate text-[15px] text-text-muted">{me.household_name}</span>
          </span>
          <ChevronRight className="size-4 text-text-muted" aria-hidden />
        </Link>
      )}

      {GROUPS.map((items) => (
        <ul key={items[0].to} className="overflow-hidden rounded-3xl bg-surface shadow-card">
          {items.map(({ to, label, description, icon: Icon }) => (
            <li key={to} className="group">
              <Link to={to} className={ROW}>
                <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[7px] bg-primary text-on-primary">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className={ROW_BODY}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-[22px]">{label}</span>
                    <span className="block truncate text-[13px] leading-[18px] text-text-muted">
                      {description}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-text-muted" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
