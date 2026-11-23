import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Merges class lists so a caller's `className` reliably beats a component's
 * defaults. Plain concatenation leaves both `bg-white` and `bg-ink` in the
 * attribute and lets the stylesheet order pick a winner, which silently
 * discards overrides.
 */
const twMerge = extendTailwindMerge({
  extend: {
    // `rounded-pill` is a project radius token, so it has to be declared as
    // part of the border-radius group to conflict correctly.
    classGroups: { rounded: [{ rounded: ["pill"] }] },
  },
});

export function cn(...values: (string | false | null | undefined)[]) {
  return twMerge(values.filter(Boolean).join(" "));
}

/* ---------------- Buttons ---------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "sage";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-white shadow-[0_1px_2px_rgb(26_25_21/0.2),inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-ink-soft disabled:bg-ink/40",
  sage: "bg-sage-600 text-white hover:bg-sage-700 disabled:bg-sage-200",
  secondary:
    "border border-ink/12 bg-white text-ink shadow-[0_1px_2px_rgb(26_25_21/0.04)] hover:border-ink/25 hover:bg-cream/60",
  ghost: "text-ink-soft hover:bg-ink/5 hover:text-ink",
  danger: "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "min-h-8 px-3 py-1.5 text-xs",
  md: "min-h-10 px-4 py-2 text-sm",
  lg: "min-h-12 px-5 py-3 text-sm",
};

function buttonClasses(
  variant: ButtonVariant,
  size: ButtonSize,
  className?: string,
) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg text-center font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-200 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-70 disabled:active:translate-y-0",
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button className={buttonClasses(variant, size, className)} {...props} />
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return <Link className={buttonClasses(variant, size, className)} {...props} />;
}

/* ---------------- Surfaces ---------------- */

export function Card({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-ink/[0.07] bg-white p-6 shadow-[0_1px_2px_rgb(26_25_21/0.04)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="display-heading text-lg text-ink">{title}</h2>
        {description ? (
          <p className="mt-1 text-sm text-ink-muted">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/* ---------------- Badges ---------------- */

type BadgeTone = "clay" | "sage" | "neutral" | "warn" | "danger" | "ok";

const BADGE_TONES: Record<BadgeTone, string> = {
  clay: "bg-clay-50 text-clay-700 border-clay-100",
  sage: "bg-sage-50 text-sage-800 border-sage-100",
  neutral: "bg-ink/[0.04] text-ink-soft border-ink/10",
  warn: "bg-amber-50 text-amber-800 border-amber-200/80",
  danger: "bg-red-50 text-red-700 border-red-200/80",
  ok: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------------- Stats ---------------- */

export function StatCard({
  label,
  value,
  hint,
  tone = "clay",
  icon,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "clay" | "sage" | "ink";
  icon?: ReactNode;
  /** When set, the whole card is a link (e.g. drill into a detail list). */
  href?: string;
}) {
  const accents = {
    clay: "bg-clay",
    sage: "bg-sage",
    ink: "bg-ink/40",
  } as const;

  const body = (
    <>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-xs font-medium text-ink-muted">
          <span
            aria-hidden="true"
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", accents[tone])}
          />
          {label}
        </p>
        <p className="display-heading mt-3 truncate text-[1.75rem] text-ink tabular-nums">
          {value}
        </p>
        {hint ? (
          <p className="mt-1 truncate text-xs text-ink-muted">{hint}</p>
        ) : null}
      </div>
      {icon ? <div className="shrink-0 text-sage">{icon}</div> : null}
      {href ? (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-ink/25 transition duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-clay"
        >
          <path d="M5 11l6-6M6 5h5v5" />
        </svg>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="group block rounded-2xl outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
      >
        <Card
          className={cn(
            "flex items-start justify-between gap-4 p-5",
            "transition duration-300 ease-out",
            "group-hover:border-ink/15 group-hover:shadow-[0_8px_24px_-8px_rgb(26_25_21/0.12)]",
          )}
        >
          {body}
        </Card>
      </Link>
    );
  }

  return (
    <Card className="flex items-start justify-between gap-4 p-5">{body}</Card>
  );
}

/* ---------------- Tables ---------------- */

export function TableShell({
  head,
  children,
  className,
}: {
  head: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-ink/[0.07] bg-white shadow-[0_1px_2px_rgb(26_25_21/0.04)]",
        className,
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead className="border-b border-ink/[0.07] bg-cream/70">
            <tr className="text-left">{head}</tr>
          </thead>
          <tbody className="divide-y divide-ink/6">{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export function Th({
  className,
  children,
  ...props
}: ComponentProps<"th">) {
  return (
    <th
      className={cn(
        "px-4 py-2.5 text-[11px] font-semibold tracking-[0.08em] text-ink-muted uppercase",
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function Td({
  className,
  children,
  ...props
}: ComponentProps<"td">) {
  return (
    <td className={cn("px-4 py-3 align-middle text-ink-soft", className)} {...props}>
      {children}
    </td>
  );
}

/* ---------------- Empty state ---------------- */

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-ink/15 bg-white/50 px-6 py-14 text-center">
      {icon ? (
        <div className="mx-auto mb-4 w-12 text-sage">{icon}</div>
      ) : null}
      <p className="display-heading text-base text-ink">{title}</p>
      {description ? (
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

/* ---------------- Progress ---------------- */

export function ProgressRing({
  value,
  total,
  size = 72,
}: {
  value: number;
  total: number;
  size?: number;
}) {
  const pct = total > 0 ? Math.min(value / total, 1) : 0;
  const radius = 16;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${value} of ${total} items counted`}
    >
      <svg
        viewBox="0 0 40 40"
        className="h-full w-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          className="text-ink/10"
        />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          className="text-sage"
          strokeDasharray={`${circumference * pct} ${circumference}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[11px] font-semibold text-ink tabular-nums">
        {total > 0 ? `${Math.round(pct * 100)}%` : "—"}
      </span>
    </div>
  );
}

export function StockBar({ ratio }: { ratio: number }) {
  const clamped = Math.max(0, Math.min(ratio, 1.35));
  const percent = Math.min(clamped / 1.35, 1) * 100;

  const tone =
    ratio < 0.25 ? "bg-red-400" : ratio < 0.6 ? "bg-amber-400" : "bg-sage";

  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-pill bg-ink/8"
      role="img"
      aria-label={`${Math.round(ratio * 100)}% of par level`}
    >
      <div
        className={cn("h-full rounded-pill transition-all", tone)}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
