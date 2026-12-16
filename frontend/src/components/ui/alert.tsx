import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const alertVariants = cva("rounded-xl px-3.5 py-2.5 text-sm", {
  variants: {
    tone: {
      error: "bg-negative/10 text-negative",
      success: "bg-positive/10 text-positive",
      info: "bg-info/10 text-info",
    },
  },
  defaultVariants: { tone: "info" },
});

type AlertProps = HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>;

export function Alert({ className, tone, ...props }: AlertProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    />
  );
}
