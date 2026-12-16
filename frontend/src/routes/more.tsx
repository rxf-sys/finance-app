import { Link } from "@tanstack/react-router";
import {
  ChevronRight,
  Landmark,
  LineChart,
  Link2,
  PiggyBank,
  ShieldCheck,
  Tags,
  Target,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";

const ITEMS = [
  { to: "/accounts", label: "Konten", description: "Konten und Kontostände", icon: Landmark },
  { to: "/budgets", label: "Budgets", description: "Monatslimits je Kategorie", icon: PiggyBank },
  { to: "/forecast", label: "Prognose", description: "Kontostand der nächsten Monate", icon: TrendingUp },
  { to: "/goals", label: "Sparziele", description: "Rücklagen und Fortschritt", icon: Target },
  { to: "/reports", label: "Berichte", description: "Jahresübersicht und Export", icon: LineChart },
  { to: "/bank", label: "Bankverbindungen", description: "Konten per Bankabruf aktuell halten", icon: Link2 },
  { to: "/import", label: "Import", description: "Kontoauszug als CSV einlesen", icon: Upload },
  {
    to: "/categories",
    label: "Kategorien & Regeln",
    description: "Kategorien ordnen, Regeln anlegen",
    icon: Tags,
  },
  { to: "/household", label: "Haushalt", description: "Mitglieder und Einladungen", icon: Users },
  {
    to: "/security",
    label: "Sicherheit",
    description: "Passkeys, Zwei-Faktor-Code und Push",
    icon: ShieldCheck,
  },
] as const;

export function MorePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-[28px] leading-tight font-bold md:text-[34px]">Mehr</h1>
      <ul className="overflow-hidden rounded-2xl bg-surface shadow-card">
        {ITEMS.map(({ to, label, description, icon: Icon }) => (
          <li key={to} className="group">
            <Link to={to} className="flex items-center gap-3 pl-4 hover:bg-surface-muted">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-primary text-on-primary">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <span className="flex flex-1 items-center gap-3 border-b border-border py-3 pr-4 group-last:border-b-0">
                <span className="flex-1">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-text-muted">{description}</span>
                </span>
                <ChevronRight className="size-4 text-text-muted" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
