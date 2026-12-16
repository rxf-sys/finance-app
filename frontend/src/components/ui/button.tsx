import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex select-none items-center whitespace-nowrap justify-center gap-2 rounded-full text-sm font-[510] transition-[background-color,transform,opacity] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 motion-reduce:active:scale-100 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(8_26_35/0.15)] hover:bg-primary-hover",
        secondary: "bg-surface-muted text-link hover:bg-surface-muted/70",
        ghost: "text-text hover:bg-surface-muted",
        danger: "bg-negative/10 text-negative hover:bg-negative/15",
      },
      size: {
        md: "h-9 px-4 text-[15px]",
        sm: "h-7 px-3 text-[13px]",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
