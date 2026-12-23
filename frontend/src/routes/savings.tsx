import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Scissors } from "lucide-react";
import type { ReactNode } from "react";
import { savingsPotentialQuery } from "@/api/planning-queries";
import { CategoryIconTile } from "@/components/category-badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { CONTRACT_INTERVAL_LABEL } from "@/lib/contracts";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";

const ROW = "flex items-center gap-3 py-3 text-sm hover:bg-selection";

/** Name and detail on the left, amount on the right; the whole row is the link. */
function RowBody({ title, detail, amount }: { title: string; detail: ReactNode; amount: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block text-xs text-text-muted">{detail}</span>
      </span>
      <span className="shrink-0 font-medium tabular-nums">{amount}</span>
      <ChevronRight className="size-4 shrink-0 text-text-muted" aria-hidden />
    </>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
      <ul className="mt-2 divide-y divide-border">{children}</ul>
    </Card>
  );
}

export function SavingsPage() {
  const { data } = useSuspenseQuery(savingsPotentialQuery);
  const { subscriptions, price_increases: increases, expensive_categories: categories } = data;
  const nothing = subscriptions.length + increases.length + categories.length === 0;

  return (
    <div className="space-y-4">
      <h1 className="text-[34px] leading-[41px] font-bold">Sparpotenzial</h1>

      {nothing && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Scissors className="size-8 text-text-muted" aria-hidden />
          <CardTitle>Gerade nichts Auffälliges</CardTitle>
          <CardDescription>
            Hier erscheinen bestätigte Abos, Preiserhöhungen deiner Verträge und Kategorien, die diesen Monat
            teurer sind als üblich.
          </CardDescription>
        </Card>
      )}

      {subscriptions.length > 0 && (
        <Section
          title={`Abos: ${formatMoney(data.subscriptions_yearly_cents)} im Jahr`}
          description="Was du davon kaum nutzt, ist am schnellsten gespart."
        >
          {subscriptions.map((s) => (
            <li key={s.contract_id}>
              <Link to="/contracts/$contractId" params={{ contractId: s.contract_id }} className={ROW}>
                <RowBody
                  title={s.name}
                  detail={
                    s.cancellation_deadline
                      ? `Kündbar bis ${formatDate(s.cancellation_deadline)}`
                      : s.last_payment_date
                        ? `Zuletzt bezahlt am ${formatDate(s.last_payment_date)}`
                        : "Noch keine Zahlung"
                  }
                  amount={`${formatMoney(s.yearly_cost_cents)} im Jahr`}
                />
              </Link>
            </li>
          ))}
        </Section>
      )}

      {increases.length > 0 && (
        <Section
          title={`Preiserhöhungen: ${formatMoney(data.price_increases_yearly_cents)} mehr im Jahr`}
          description="Verträge, die in den letzten zwölf Monaten teurer wurden. Ein Vergleich kann sich lohnen."
        >
          {increases.map((p) => (
            <li key={p.contract_id}>
              <Link to="/contracts/$contractId" params={{ contractId: p.contract_id }} className={ROW}>
                <RowBody
                  title={p.name}
                  detail={`${formatMoney(p.old_cents)} auf ${formatMoney(p.new_cents)} ${CONTRACT_INTERVAL_LABEL[p.interval]}, seit ${formatDate(p.since)}`}
                  amount={`+${formatMoney(p.extra_yearly_cents)} im Jahr`}
                />
              </Link>
            </li>
          ))}
        </Section>
      )}

      {categories.length > 0 && (
        <Section
          title="Diesen Monat teurer als üblich"
          description={`Verglichen mit dem mittleren Monat der letzten ${data.usual_months}, ohne Zahlungen für Verträge.`}
        >
          {categories.map((c) => (
            <li key={c.category_id}>
              <Link to="/transactions" search={{ category: c.category_id }} className={ROW}>
                <CategoryIconTile category={c} />
                <RowBody
                  title={c.name}
                  detail={`${formatMoney(c.current_cents)} statt üblich ${formatMoney(c.usual_cents)}`}
                  amount={`+${formatMoney(c.over_cents)}`}
                />
              </Link>
            </li>
          ))}
        </Section>
      )}
    </div>
  );
}
