"use client";

import { useActionState } from "react";

import { loginAction, type LoginState } from "@/lib/actions/auth";
import { Button } from "@/components/ui";

const INITIAL: LoginState = { error: null };

const DEMO_ACCOUNTS = [
  { email: "super@juniperkitchen.com", label: "Group admin · all outlets" },
  { email: "harbour@juniperkitchen.com", label: "Outlet admin · Harbour Street" },
  { email: "hillcrest@juniperkitchen.com", label: "Outlet admin · Hillcrest" },
];

const INPUT =
  "w-full rounded-lg border border-ink/12 bg-white px-3.5 py-2.5 text-sm text-ink shadow-[0_1px_2px_rgb(26_25_21/0.04)] outline-none transition placeholder:text-ink-muted/60 focus:border-ink/30 focus:ring-4 focus:ring-ink/[0.06]";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, INITIAL);

  return (
    <div className="space-y-8">
      <form action={formAction} className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Work email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue="super@juniperkitchen.com"
            placeholder="you@restaurant.com"
            className={INPUT}
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            defaultValue="demo1234"
            placeholder="••••••••"
            className={INPUT}
          />
        </div>

        {state.error ? (
          <p
            role="alert"
            className="animate-page-in rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {state.error}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <details className="group rounded-xl border border-ink/[0.08] bg-cream/60 text-xs">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 font-medium text-ink-soft select-none [&::-webkit-details-marker]:hidden">
          Demo accounts
          <svg
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5 text-ink-muted transition-transform duration-300 group-open:rotate-180"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" />
          </svg>
        </summary>
        <div className="border-t border-ink/[0.06] px-4 py-3">
          <ul className="space-y-1.5 text-ink-soft">
            {DEMO_ACCOUNTS.map((account) => (
              <li key={account.email} className="flex flex-wrap gap-x-2">
                <code className="font-medium text-ink">{account.email}</code>
                <span className="text-ink-muted">{account.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-ink-muted">
            Password for every demo account:{" "}
            <code className="font-medium text-ink">demo1234</code>
          </p>
        </div>
      </details>
    </div>
  );
}
