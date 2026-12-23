import { cn } from "@/lib/utils";

/**
 * The app icon: three quarters of a disc are spent, the coin in the free quarter is what remains.
 * Same drawing as `public/favicon.svg`; the PNG icons are rendered from it (see docs/design.md).
 * Decorative, because the product name always stands next to it.
 */
export function AppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("shrink-0 rounded-[22.66%] bg-[#0e4d55]", className)}
      aria-hidden="true"
    >
      <path d="M251 111V247a14 14 0 0 0 14 14H401A150 150 0 1 1 251 111Z" fill="#f0f0ea" />
      <circle cx="343" cy="169" r="68" fill="#5fa69b" />
    </svg>
  );
}
