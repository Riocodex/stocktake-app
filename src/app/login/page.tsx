import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/brand/marks";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/app");

  const [outletCount, itemCount] = await Promise.all([
    prisma.outlet.count(),
    prisma.inventoryItem.count({ where: { isActive: true } }),
  ]);

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[1fr_1.1fr]">
      {/* Form panel */}
      <section className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="w-fit" aria-label={`${BRAND.name} home`}>
          <Logo />
        </Link>

        <div className="animate-rise mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="display-heading text-3xl text-ink">Welcome back</h1>
          <p className="mt-2 mb-8 text-sm text-ink-muted">
            Sign in to your workspace. Outlet admins see their own venue; group
            admins see every outlet.
          </p>

          <LoginForm />
        </div>

        <p className="text-xs text-ink-muted">
          <Link
            href="/"
            className="inline-flex items-center gap-1 transition-colors hover:text-ink"
          >
            <span aria-hidden="true">←</span> Back to home
          </Link>
        </p>
      </section>

      {/* Product panel */}
      <section className="relative hidden overflow-hidden bg-ink p-4 lg:block">
        <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl bg-[#22211c] px-12 py-12 ring-1 ring-white/[0.06]">
          <div
            aria-hidden
            className="dot-grid pointer-events-none absolute inset-0 opacity-[0.35] invert"
          />

          <div className="relative max-w-md">
            <p className="eyebrow text-clay-300">{BRAND.tagline}</p>
            <h2 className="display-heading mt-4 text-4xl leading-[1.08] text-white">
              Count the shelf.
              <br />
              <span className="text-white/45">We&rsquo;ll do the maths.</span>
            </h2>
            <p className="mt-5 text-sm leading-relaxed text-white/55">
              Photograph a shelf, weigh a bottle or tap in a number. {BRAND.name}{" "}
              updates stock, costs and reorder levels across every outlet the
              moment a count is submitted.
            </p>
          </div>

          <div className="animate-float relative mt-10 max-w-md rounded-xl bg-white p-4 shadow-2xl shadow-black/40">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-medium text-ink-muted">
                  Bar count · in progress
                </p>
                <p className="display-heading mt-0.5 text-base text-ink">
                  ST-0142
                </p>
              </div>
              <span className="rounded-md border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                Draft
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              {[
                { name: "Aperol 70cl", qty: "6 btl", w: "w-3/4" },
                { name: "House red, case", qty: "3.5 cs", w: "w-1/2" },
                { name: "Oat milk 1L", qty: "14 ea", w: "w-5/6" },
              ].map((row, index) => (
                <div key={row.name} className="flex items-center gap-3">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sage-50 text-sage-700">
                    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3.5 8.5l3 3 6-7" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">
                      {row.name}
                    </p>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink/[0.06]">
                      <div
                        className={`animate-bar-fill h-full rounded-full bg-sage ${row.w}`}
                        style={{ animationDelay: `${index * 250}ms` }}
                      />
                    </div>
                  </div>
                  <span className="text-xs font-medium text-ink tabular-nums">
                    {row.qty}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <dl className="relative mt-10 grid grid-cols-3 gap-6 border-t border-white/10 pt-6">
            {[
              { value: String(outletCount), label: "Outlets connected" },
              { value: String(itemCount), label: "Products tracked" },
              { value: "1 photo", label: "Per shelf" },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="display-heading text-2xl text-white tabular-nums">
                  {stat.value}
                </dt>
                <dd className="mt-1 text-xs text-white/45">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </main>
  );
}
