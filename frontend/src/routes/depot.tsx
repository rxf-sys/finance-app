import { useQuery } from "@tanstack/react-query";
import { ChartCandlestick, Lock, Plus } from "lucide-react";
import { useState } from "react";
import type { InvestmentPosition } from "@/api/client";
import { investmentsQuery } from "@/api/planning-queries";
import { PositionDialog } from "@/components/position-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { categoryColor } from "@/lib/categories";
import { formatDate } from "@/lib/format";
import {
  formatQuantity,
  gainPercent,
  INVESTMENT_KIND_COLOR,
  INVESTMENT_KIND_LABEL,
  summarize,
} from "@/lib/investments";
import { formatMoney, formatSignedMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

function gainText(investedCents: number, valueCents: number): string {
  const percent = gainPercent(investedCents, valueCents);
  const gain = formatSignedMoney(valueCents - investedCents);
  return percent === null ? gain : `${gain} (${percent})`;
}

function gainColor(investedCents: number, valueCents: number): string {
  if (valueCents > investedCents) return "text-positive";
  return valueCents < investedCents ? "text-negative" : "text-text-muted";
}

function Summary({ positions }: { positions: InvestmentPosition[] }) {
  const { investedCents, valueCents, kinds } = summarize(positions);
  return (
    <Card>
      <p className="text-sm text-text-muted">Wert</p>
      <p className="text-3xl font-semibold tabular-nums">{formatMoney(valueCents)}</p>
      <p className="mt-1 text-sm">
        <span className={cn("font-medium tabular-nums", gainColor(investedCents, valueCents))}>
          {gainText(investedCents, valueCents)}
        </span>{" "}
        <span className="text-text-muted">bei {formatMoney(investedCents)} bezahlt</span>
      </p>
      {kinds.length > 0 && (
        <>
          <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {kinds.map(({ kind, valueCents: value }) => (
              <span
                key={kind}
                style={{ flexGrow: value, backgroundColor: categoryColor(INVESTMENT_KIND_COLOR[kind]) }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {kinds.map(({ kind, percent }) => (
              <li key={kind} className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: categoryColor(INVESTMENT_KIND_COLOR[kind]) }}
                  aria-hidden
                />
                {INVESTMENT_KIND_LABEL[kind]}
                <span className="text-text-muted tabular-nums">{percent} %</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-text-muted">
        Alles in Euro. Das Depot zählt nicht zum Vermögen auf der Übersicht.
      </p>
    </Card>
  );
}

function PositionRow({ position, onOpen }: { position: InvestmentPosition; onOpen: () => void }) {
  const { invested_cents: invested, value_cents: value } = position;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
      >
        <span
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: categoryColor(INVESTMENT_KIND_COLOR[position.kind]) }}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{position.name}</span>
            {position.visibility === "private" && (
              <Lock className="size-3 shrink-0 text-text-muted" aria-label="Privat" />
            )}
          </span>
          <span className="block text-xs text-text-muted">
            {formatQuantity(position.quantity)} Stück · Stand {formatDate(position.valued_on)}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-sm font-medium">{formatMoney(value)}</span>
          <span className={cn("block text-xs", gainColor(invested, value))}>{gainText(invested, value)}</span>
        </span>
      </button>
    </li>
  );
}

export function DepotPage() {
  const { data: positions, isError } = useQuery(investmentsQuery);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = positions?.find((p) => p.id === openId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[34px] leading-[41px] font-bold">Depot</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden /> Neue Position
        </Button>
      </div>

      {isError && <Alert tone="error">Das Depot konnte nicht geladen werden.</Alert>}
      {positions?.length === 0 && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <ChartCandlestick className="size-8 text-text-muted" aria-hidden />
          <CardTitle>Noch keine Positionen</CardTitle>
          <CardDescription>
            Trage Aktien, ETFs oder Krypto ein und behalte Wert und Gewinn im Blick.
          </CardDescription>
        </Card>
      )}
      {positions && positions.length > 0 && (
        <>
          <Summary positions={positions} />
          <ul className="divide-y divide-border overflow-hidden rounded-3xl bg-surface shadow-card">
            {positions.map((position) => (
              <PositionRow key={position.id} position={position} onOpen={() => setOpenId(position.id)} />
            ))}
          </ul>
        </>
      )}

      <PositionDialog open={creating} onOpenChange={setCreating} />
      <PositionDialog open={open !== undefined} onOpenChange={() => setOpenId(null)} position={open} />
    </div>
  );
}
