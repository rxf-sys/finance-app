import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-xl border border-transparent bg-surface-muted px-3 text-sm text-text transition-shadow placeholder:text-text-muted",
        "focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/20 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
