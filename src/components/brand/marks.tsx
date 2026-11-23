import type { SVGProps } from "react";

import { BRAND } from "@/lib/brand";
import { cn } from "@/components/ui";

/**
 * The Larder mark: three shelves at falling stock levels inside a rounded
 * tile. The tile takes `currentColor`, the shelves stay white.
 */
export function LogoMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("h-8 w-8 text-clay", className)}
      {...props}
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <rect x="8" y="9" width="16" height="3" rx="1.5" fill="#fff" />
      <rect x="8" y="14.5" width="11" height="3" rx="1.5" fill="#fff" fillOpacity=".85" />
      <rect x="8" y="20" width="6" height="3" rx="1.5" fill="#fff" fillOpacity=".7" />
    </svg>
  );
}

export function Logo({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="h-7 w-7" />
      <span
        className={cn(
          "font-display text-[1.2rem] font-semibold tracking-[-0.03em]",
          tone === "light" ? "text-white" : "text-ink",
        )}
      >
        {BRAND.name}
      </span>
    </span>
  );
}
