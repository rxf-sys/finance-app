import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { api, mutationErrorMessage, unwrap } from "@/api/client";
import { accountsQuery, invalidateLedger } from "@/api/queries";
import type { components } from "@/api/schema";
import { AccountDialog } from "@/components/account-dialog";
import { Amount } from "@/components/amount";
import { CategoryPicker } from "@/components/category-picker";
import { FileDrop } from "@/components/file-drop";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatDate } from "@/lib/format";
import { checkUploadFile, fileToBase64 } from "@/lib/import";
import {
  type Mapping,
  mappedRequest,
  mappedRows,
  sourceKey,
  suggestedMapping,
  type V1Analysis,
} from "@/lib/orynthia";
import { Count } from "@/routes/import";

type ImportRun = components["schemas"]["ImportRunOut"];
type Upload = { name: string; base64: string };

const SKIP = "skip";

export function ImportOrynthiaPage() {
  const queryClient = useQueryClient();
  const [upload, setUpload] = useState<Upload | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Mapping>({ accounts: {}, categories: {} });

  const analyze = useMutation({
    mutationFn: async (file: Upload) =>
      unwrap(
        await api.POST("/api/imports/orynthia/analyze", {
          body: { content_base64: file.base64, filename: file.name },
        }),
      ),
    onSuccess: (data) => setMapping(suggestedMapping(data)),
  });

  const commit = useMutation({
    mutationFn: async (data: V1Analysis) => {
      if (!upload) throw new Error("incomplete");
      return unwrap(
        await api.POST("/api/imports/orynthia", {
          body: {
            content_base64: upload.base64,
            filename: upload.name,
            ...mappedRequest(data, mapping),
          },
        }),
      );
    },
    onSuccess: () => invalidateLedger(queryClient),
  });

  async function pickFile(chosen: File | undefined) {
    if (!chosen) return;
    const problem = checkUploadFile(chosen);
    setFileError(problem);
    if (problem) return;
    try {
      const file = { name: chosen.name, base64: await fileToBase64(chosen) };
      setUpload(file);
      analyze.mutate(file);
    } catch {
      setFileError("Die Datei konnte nicht gelesen werden.");
    }
  }

  function reset() {
    setUpload(null);
    setFileError(null);
    analyze.reset();
    commit.reset();
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to="/import" className="inline-flex items-center gap-1 text-sm text-link">
          <ArrowLeft className="size-4" aria-hidden /> Import
        </Link>
        <h1 className="text-[34px] leading-[41px] font-bold">Aus Orynthia v1 übernehmen</h1>
      </div>

      {commit.data ? (
        <ResultCard runs={commit.data} onAgain={reset} />
      ) : analyze.data ? (
        <MappingStep
          analysis={analyze.data}
          mapping={mapping}
          onMapping={setMapping}
          pending={commit.isPending}
          error={mutationErrorMessage(commit.error, {
            404: "Ein gewähltes Konto oder eine Kategorie gibt es nicht mehr. Bitte die Seite neu laden.",
            409: "Gleichzeitig lief ein anderer Import. Bitte noch einmal versuchen.",
          })}
          onBack={reset}
          onImport={() => commit.mutate(analyze.data)}
        />
      ) : (
        <Card className="space-y-5">
          <div>
            <CardTitle>Export aus Orynthia v1 wählen</CardTitle>
            <CardDescription>
              In v1 unter Transaktionen ohne Suche und Filter auf „Export“ gehen und die Datei unverändert
              hier ablegen, bis 5 MB. Übernommen werden Buchungen und ihre Kategorien. Verträge, Budgets,
              Sparziele, Notizen und Schlagwörter enthält dieser Export nicht.
            </CardDescription>
          </div>
          <FileDrop onFile={pickFile} fileName={upload?.name} busy={analyze.isPending} />
          <ErrorAlert
            message={
              fileError ??
              mutationErrorMessage(analyze.error, {
                413: "Die Datei ist größer als 5 MB und kann nicht importiert werden.",
                422: "Das ist kein unveränderter Export aus Orynthia v1.",
              })
            }
          />
        </Card>
      )}
    </div>
  );
}

function ErrorAlert({ message }: { message: string | null }) {
  return message ? <Alert tone="error">{message}</Alert> : null;
}

function MappingStep({
  analysis,
  mapping,
  onMapping,
  pending,
  error,
  onBack,
  onImport,
}: {
  analysis: V1Analysis;
  mapping: Mapping;
  onMapping: (mapping: Mapping) => void;
  pending: boolean;
  error: string | null;
  onBack: () => void;
  onImport: () => void;
}) {
  const { data: accounts = [] } = useQuery(accountsQuery);
  const [creating, setCreating] = useState(false);
  const active = accounts.filter((a) => !a.is_archived);
  const rows = mappedRows(analysis, mapping);
  const filled = active.filter(
    (a) => a.transaction_count > 0 && Object.values(mapping.accounts).includes(a.id),
  );

  return (
    <>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Konten zuordnen</CardTitle>
            <CardDescription>Noch nichts gespeichert. Fehlt ein Konto, lege es zuerst an.</CardDescription>
          </div>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Konto anlegen
          </Button>
        </div>
        <ul className="divide-y divide-border">
          {analysis.accounts.map(({ source, rows: count, sum_cents, first_date, last_date }) => {
            const key = sourceKey(source);
            return (
              <li key={key} className="grid gap-2 py-3 sm:grid-cols-2 sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {source.name}
                    <span className="font-normal text-text-muted"> · {source.bank}</span>
                  </p>
                  <p className="text-xs text-text-muted">
                    {count} Buchungen, {formatDate(first_date)} bis {formatDate(last_date)}, Summe{" "}
                    <Amount cents={sum_cents} />
                  </p>
                </div>
                <Select
                  aria-label={`Ziel für ${source.name}`}
                  value={mapping.accounts[key] ?? SKIP}
                  onValueChange={(value) =>
                    onMapping({
                      ...mapping,
                      accounts: { ...mapping.accounts, [key]: value === SKIP ? null : value },
                    })
                  }
                  options={[
                    { value: SKIP, label: "Nicht übernehmen" },
                    ...active.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </li>
            );
          })}
        </ul>
        {filled.length > 0 && (
          <Alert tone="info">
            {filled.map((a) => a.name).join(", ")}: Hier gibt es schon Buchungen. Was dort bereits per
            Bankabruf ankam, steht nach der Übernahme doppelt im Konto, weil sich beide Quellen nicht
            abgleichen lassen.
          </Alert>
        )}
      </Card>

      {analysis.categories.length > 0 && (
        <Card className="space-y-4">
          <div>
            <CardTitle>Kategorien zuordnen</CardTitle>
            <CardDescription>
              Zugeordnete Kategorien gelten wie von Hand gesetzt. Ohne Zuordnung entscheiden deine Regeln.
            </CardDescription>
          </div>
          <ul className="divide-y divide-border">
            {analysis.categories.map(({ name, rows: count }) => (
              <li key={name} className="grid gap-2 py-3 sm:grid-cols-2 sm:items-center sm:gap-4">
                <p className="min-w-0 truncate text-sm font-medium">
                  {name}
                  <span className="font-normal text-text-muted"> · {count} Buchungen</span>
                </p>
                <CategoryPicker
                  aria-label={`Kategorie für ${name}`}
                  value={mapping.categories[name] ?? null}
                  onChange={(id) =>
                    onMapping({ ...mapping, categories: { ...mapping.categories, [name]: id } })
                  }
                  placeholder="Regeln entscheiden"
                  clearLabel="Regeln entscheiden"
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {analysis.errors_total > 0 && (
        <Alert tone="error">
          <p className="font-medium">
            {analysis.errors_total} von {analysis.rows_total} Zeilen sind nicht lesbar und werden ausgelassen:
          </p>
          <ul className="mt-1 list-inside list-disc">
            {analysis.errors.map((e) => (
              <li key={e.line_no}>
                Zeile {e.line_no}: {e.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      <ErrorAlert message={error} />

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft aria-hidden /> Andere Datei
        </Button>
        <Button disabled={pending || rows === 0} onClick={onImport}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {rows} Buchungen übernehmen
        </Button>
      </div>

      <AccountDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

function ResultCard({ runs, onAgain }: { runs: ImportRun[]; onAgain: () => void }) {
  const { data: accounts = [] } = useQuery(accountsQuery);
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const total = (pick: (run: ImportRun) => number) => runs.reduce((sum, run) => sum + pick(run), 0);

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-positive/10 text-positive">
          <Check aria-hidden />
        </span>
        <CardTitle>Übernahme abgeschlossen</CardTitle>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Count label="Neu" value={total((r) => r.rows_new)} />
        <Count label="Duplikate" value={total((r) => r.rows_duplicate)} />
        <Count label="Übersprungen" value={total((r) => r.rows_skipped)} />
      </div>
      <ul className="divide-y divide-border">
        {runs.map((run) => (
          <li key={run.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0 truncate">{names.get(run.account_id) ?? "Konto"}</span>
            <Link
              to="/accounts/$accountId"
              params={{ accountId: run.account_id }}
              className="shrink-0 text-link"
            >
              {run.rows_new} neu, Konto ansehen
            </Link>
          </li>
        ))}
      </ul>
      <Alert tone="info">
        Der Export enthält keine Kontostände. Vergleiche den Stand jedes Kontos mit deiner Bank und passe bei
        Bedarf den Anfangssaldo an. Verbindest du danach eine Bank, wähle als Startdatum den Tag nach der
        letzten übernommenen Buchung.
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/transactions" search={{ period: "all" }}>
            Buchungen ansehen
          </Link>
        </Button>
        <Button variant="secondary" onClick={onAgain}>
          Weitere Datei
        </Button>
      </div>
    </Card>
  );
}
