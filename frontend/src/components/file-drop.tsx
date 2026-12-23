import { FileUp, Loader2 } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  onFile: (file: File | undefined) => void;
  /** Name of the file being read, shown while `busy`. */
  fileName?: string;
  busy: boolean;
  /** Why no file can be chosen yet; disables the button. */
  blockedReason?: string;
};

/** Drop area plus button for one CSV file. */
export function FileDrop({ onFile, fileName, busy, blockedReason }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    onFile(event.dataTransfer.files[0]);
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop target; the button inside is the keyboard path
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-10 text-center",
        dragging ? "border-primary bg-primary/5" : "border-border",
      )}
    >
      {busy ? (
        <Loader2 className="size-8 animate-spin text-text-muted" aria-hidden />
      ) : (
        <FileUp className="size-8 text-text-muted" aria-hidden />
      )}
      <p className="text-sm">
        {busy ? `${fileName} wird analysiert …` : "CSV-Datei hierher ziehen oder auswählen"}
      </p>
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        className="sr-only"
        aria-label="CSV-Datei auswählen"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <Button
        variant="secondary"
        disabled={busy || blockedReason !== undefined}
        onClick={() => input.current?.click()}
      >
        Datei auswählen
      </Button>
      {blockedReason && <p className="text-xs text-text-muted">{blockedReason}</p>}
    </div>
  );
}
