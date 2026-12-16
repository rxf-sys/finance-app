import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full rounded-xl border border-transparent bg-surface-muted px-3 py-2 text-sm text-text transition-shadow placeholder:text-text-muted",
        "focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/20 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
