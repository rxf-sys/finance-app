import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import {
  type AccountVisibility,
  api,
  type InvestmentKind,
  type InvestmentPosition,
  mutationErrorMessage,
  unwrap,
} from "@/api/client";
import { investmentsQuery } from "@/api/planning-queries";
import { FormField } from "@/components/form-field";
import { MoneyInput } from "@/components/money-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { formatQuantity, INVESTMENT_KIND_LABEL, parseQuantity } from "@/lib/investments";
import { formatMoneyInput, parseMoneyInput } from "@/lib/money";

const KIND_OPTIONS = (Object.keys(INVESTMENT_KIND_LABEL) as InvestmentKind[]).map((value) => ({
  value,
  label: INVESTMENT_KIND_LABEL[value],
}));

const VISIBILITY_OPTIONS = [
  { value: "shared", label: "Geteilt (Haushalt)" },
  { value: "private", label: "Privat (nur ich)" },
];

function PositionForm({ position, onDone }: { position?: InvestmentPosition; onDone: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(position?.name ?? "");
  const [symbol, setSymbol] = useState(position?.symbol ?? "");
  const [kind, setKind] = useState<InvestmentKind>(position?.kind ?? "etf");
  const [quantity, setQuantity] = useState(position ? formatQuantity(position.quantity) : "");
  const [invested, setInvested] = useState(position ? formatMoneyInput(position.invested_cents) : "");
  const [value, setValue] = useState(position ? formatMoneyInput(position.value_cents) : "");
  const [purchasedOn, setPurchasedOn] = useState(position?.purchased_on ?? "");
  const [visibility, setVisibility] = useState<AccountVisibility>(position?.visibility ?? "shared");
  const [note, setNote] = useState(position?.note ?? "");

  const parsedQuantity = parseQuantity(quantity);
  const investedCents = parseMoneyInput(invested);
  const valueCents = parseMoneyInput(value);
  const valueMissing = value.trim() === "";
  const valid =
    name.trim() !== "" &&
    parsedQuantity !== null &&
    investedCents !== null &&
    investedCents >= 0 &&
    (valueMissing ? !position : valueCents !== null && valueCents >= 0);

  const done = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: investmentsQuery.queryKey });
    toast.show(message);
    onDone();
  };

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: name.trim(),
        symbol: symbol.trim() || null,
        kind,
        quantity: parsedQuantity ?? "",
        invested_cents: investedCents ?? 0,
        purchased_on: purchasedOn || null,
        note: note.trim() || null,
        visibility,
      };
      if (!position)
        return unwrap(await api.POST("/api/investments", { body: { ...body, value_cents: valueCents } }));
      return unwrap(
        await api.PATCH("/api/investments/{position_id}", {
          params: { path: { position_id: position.id } },
          // Sending the value marks it as looked up today, so only send it when it was edited.
          body:
            value === formatMoneyInput(position.value_cents) ? body : { ...body, value_cents: valueCents },
        }),
      );
    },
    onSuccess: () => done("Position gespeichert."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.DELETE("/api/investments/{position_id}", { params: { path: { position_id: id } } })),
    onSuccess: () => done("Position gelöscht."),
  });
  const [confirming, setConfirming] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid) save.mutate();
  }

  const error =
    mutationErrorMessage(save.error, {
      403: "Nur wer die Position angelegt hat, kann sie privat stellen.",
      404: "Die Position gibt es nicht mehr.",
      422: "Bitte die Angaben prüfen. Das Kaufdatum darf nicht in der Zukunft liegen.",
    }) ?? mutationErrorMessage(remove.error, { 404: "Die Position gibt es nicht mehr." });
  const pending = save.isPending || remove.isPending;

  return (
    <form onSubmit={submit} className="mt-4 space-y-4">
      <FormField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={100}
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="position-kind">Art</Label>
          <Select
            id="position-kind"
            value={kind}
            onValueChange={(v) => setKind(v as InvestmentKind)}
            options={KIND_OPTIONS}
          />
        </div>
        <FormField
          label="ISIN oder Kürzel (optional)"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          maxLength={64}
          autoComplete="off"
        />
        <FormField
          label="Stück"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="12,5"
          aria-invalid={quantity.trim() !== "" && parsedQuantity === null}
          required
        />
        <FormField
          label="Kaufdatum (optional)"
          type="date"
          value={purchasedOn}
          onChange={(e) => setPurchasedOn(e.target.value)}
        />
        <MoneyInput
          label="Bezahlt insgesamt"
          value={invested}
          onChange={setInvested}
          hint="Mit Gebühren."
          required
        />
        <MoneyInput
          label="Aktueller Wert insgesamt"
          value={value}
          onChange={setValue}
          hint={position ? "Aus der App deiner Bank." : "Leer lassen, wenn gerade erst gekauft."}
          required={position !== undefined}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="position-visibility">Sichtbarkeit</Label>
        <Select
          id="position-visibility"
          value={visibility}
          onValueChange={(v) => setVisibility(v as AccountVisibility)}
          options={VISIBILITY_OPTIONS}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="position-note">Notiz (optional)</Label>
        <Textarea
          id="position-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
        />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        {position &&
          (confirming ? (
            <Button
              type="button"
              variant="danger"
              className="mr-auto"
              disabled={pending}
              onClick={() => remove.mutate(position.id)}
            >
              Endgültig löschen
            </Button>
          ) : (
            <Button type="button" variant="ghost" className="mr-auto" onClick={() => setConfirming(true)}>
              Löschen
            </Button>
          ))}
        <Button type="button" variant="secondary" onClick={onDone}>
          Abbrechen
        </Button>
        <Button type="submit" disabled={pending || !valid}>
          {position ? "Speichern" : "Position anlegen"}
        </Button>
      </div>
    </form>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this position; without it the dialog creates one. */
  position?: InvestmentPosition;
};

export function PositionDialog({ open, onOpenChange, position }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{position ? "Position bearbeiten" : "Neue Position"}</DialogTitle>
        <DialogDescription>Kurse werden nicht abgerufen, den Wert trägst du selbst ein.</DialogDescription>
        {open && <PositionForm position={position} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
