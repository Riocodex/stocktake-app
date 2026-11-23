import type { ReactNode } from "react";

import { BRAND } from "@/lib/brand";
import { ButtonLink, cn } from "@/components/ui";
import { HeroPreview } from "@/components/marketing/hero-preview";
import { Reveal } from "@/components/marketing/reveal";

const SEGMENTS = [
  "Restaurants",
  "Cafés",
  "Cocktail bars",
  "Hotel F&B",
  "Bakeries",
  "Delivery kitchens",
  "Catering",
  "Multi-site groups",
];

const STEPS = [
  {
    title: "Set up your catalogue",
    body: "Products, suppliers, par levels and recipes, shared across the group with prices kept per outlet.",
  },
  {
    title: "Count your way",
    body: "Photograph a shelf, weigh an open bottle or tap in a number, on the web or on your phone. Drafts save as you go.",
  },
  {
    title: "Review, then submit",
    body: "Uncertain lines are flagged for a second look. Nothing touches live stock until you submit, then stock, costs and reorder levels update together.",
  },
];

const PRINCIPLES = [
  {
    title: "A person signs off every count",
    body: "AI drafts the numbers. Your team confirms them. Low-confidence lines are highlighted, never hidden.",
  },
  {
    title: "Every movement is on record",
    body: "Counts, deliveries, wastage and transfers each leave an audit trail you can filter and export.",
  },
  {
    title: "Each team sees its own venue",
    body: "Outlet admins only see their outlet, enforced on the server. Group admins see everything.",
  },
];

const FAQ = [
  {
    q: "How does photo counting work?",
    a: "Take a photo of a shelf or storage area. The image is read against your own product catalogue, so it matches labels to the products you actually stock, counts visible units and picks up legible price tags. Everything lands as a draft for you to review.",
  },
  {
    q: "What happens when the AI gets something wrong?",
    a: "You fix it in a tap. Lines below 70% confidence are highlighted, labels it can't match are listed separately for you to map or ignore, and any line you edit is marked as human-verified.",
  },
  {
    q: "What about open bottles and part-used stock?",
    a: "Count by weight. Pop the bottle or tub on a scale and enter the reading; the count is converted into stock units using the product's full and empty weights.",
  },
  {
    q: "Can I run several venues from one account?",
    a: "Yes. Keep one catalogue for the group, set prices and par levels per outlet, compare outlets side by side and move stock between them with transfers.",
  },
  {
    q: "Does it work on a phone?",
    a: `Yes. ${BRAND.name} runs in the browser and has a companion app for iPhone and Android, so counts, deliveries and wastage can be logged where the stock is.`,
  },
  {
    q: "Can I get my data out?",
    a: "Any stock take can be downloaded as a CSV, and the full movement history is filterable by outlet, product and type.",
  },
];

export default function HomePage() {
  return (
    <>
      <Hero />
      <Segments />
      <Statement />
      <Features />
      <HowItWorks />
      <MultiSite />
      <Principles />
      <Faq />
      <FinalCta />
    </>
  );
}

/* ---------------- Sections ---------------- */

function Hero() {
  return (
    <section className="relative overflow-hidden pt-32 pb-20 sm:pt-40 sm:pb-28">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[38rem] bg-gradient-to-b from-cream to-white"
      />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p
            className="animate-rise inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3 py-1 text-xs text-ink-soft"
            style={{ animationDelay: "0ms" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-clay" />
            Stock control for restaurants, cafés and bars
          </p>
          <h1
            className="animate-rise display-heading mt-6 text-[2.6rem] leading-[1.04] text-ink sm:text-6xl md:text-[4.25rem]"
            style={{ animationDelay: "80ms" }}
          >
            Stock control that
            <br className="hidden sm:block" />{" "}
            <span className="text-ink/40">keeps up with service.</span>
          </h1>
          <p
            className="animate-rise mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg"
            style={{ animationDelay: "160ms" }}
          >
            Photo stock takes, recipe costing, purchasing and wastage in one
            place. Count in minutes, order with confidence and watch your
            margins in real time, across every outlet.
          </p>
          <div
            className="animate-rise mt-9 flex flex-wrap items-center justify-center gap-3"
            style={{ animationDelay: "240ms" }}
          >
            <ButtonLink href="/login" size="lg" className="group">
              Get started
              <Arrow />
            </ButtonLink>
            <ButtonLink
              href={`mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(`${BRAND.name} demo`)}`}
              size="lg"
              variant="secondary"
            >
              Book a demo
            </ButtonLink>
          </div>
          <p
            className="animate-rise mt-5 text-xs text-ink-muted"
            style={{ animationDelay: "300ms" }}
          >
            Web, iPhone and Android · Set up in an afternoon
          </p>
        </div>

        <div
          className="animate-rise mx-auto mt-16 max-w-5xl sm:mt-20"
          style={{ animationDelay: "380ms" }}
        >
          <HeroPreview />
        </div>
      </div>
    </section>
  );
}

function Segments() {
  const row = [...SEGMENTS, ...SEGMENTS];
  return (
    <section className="border-y border-ink/[0.06] bg-white py-6">
      <div className="mx-auto flex max-w-6xl items-center gap-8 px-5 sm:px-8">
        <p className="hidden shrink-0 text-xs text-ink-muted sm:block">
          Built for
        </p>
        <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <ul className="animate-marquee flex w-max gap-10">
            {row.map((segment, index) => (
              <li
                key={`${segment}-${index}`}
                className="display-heading text-lg whitespace-nowrap text-ink/35"
              >
                {segment}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Statement() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto max-w-4xl px-5 sm:px-8">
        <Reveal>
          <p className="display-heading text-[1.75rem] leading-[1.25] text-ink/35 sm:text-4xl sm:leading-[1.2]">
            Clipboards and spreadsheets cost kitchens more than they think.{" "}
            <span className="text-ink">
              {BRAND.name} turns the Sunday-night stock take into a count that
              takes minutes
            </span>{" "}
            and turns every number into a decision: what to order, what to
            reprice, what to stop wasting.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-cream/60 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionIntro
          eyebrow="Features"
          title="Everything between the delivery door and the plate."
          body="One system for counting, costing and buying, so the numbers in the kitchen and the numbers in the office finally agree."
        />

        <div className="mt-14 grid gap-4 md:grid-cols-3">
          <Reveal className="md:col-span-2">
            <FeatureCard
              title="Photo stock takes"
              body="Snap a shelf. Labels are matched to your catalogue, units are counted and price tags are read. You review the draft, then submit."
              className="h-full"
            >
              <PhotoIllustration />
            </FeatureCard>
          </Reveal>
          <Reveal delay={80}>
            <FeatureCard
              title="Count by weight"
              body="Weigh open bottles and tubs. Grams become stock units automatically."
              className="h-full"
            >
              <WeightIllustration />
            </FeatureCard>
          </Reveal>
          <Reveal>
            <FeatureCard
              title="Recipe & dish costing"
              body="Build dishes from ingredients and see live cost and margin. Get alerted when a price rise eats into a plate."
              className="h-full"
            >
              <MarginIllustration />
            </FeatureCard>
          </Reveal>
          <Reveal delay={80} className="md:col-span-2">
            <FeatureCard
              title="Purchasing & invoices"
              body="Order from suppliers, route orders for approval, and upload invoices. Lines are read, matched to your products and received into stock."
              className="h-full"
            >
              <InvoiceIllustration />
            </FeatureCard>
          </Reveal>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Wastage",
              body: "Log spoilage and breakage with a photo and a reason, and see what it costs.",
              icon: "M12 9v4M12 17h.01M10.3 3.3l-8 14A2 2 0 0 0 4 20h16a2 2 0 0 0 1.7-2.7l-8-14a2 2 0 0 0-3.4 0Z",
            },
            {
              title: "Transfers",
              body: "Send stock between outlets and confirm it on arrival, with both sides kept in step.",
              icon: "M7 17l-5-5 5-5M17 7l5 5-5 5M3 12h18",
            },
            {
              title: "Reorder levels",
              body: "Set par levels per outlet and see what's running low before service does.",
              icon: "M3 3v18h18M7 15l4-4 3 3 5-6",
            },
            {
              title: "Full history",
              body: "Every count, delivery and adjustment in one filterable timeline.",
              icon: "M12 8v5l3 2M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5",
            },
          ].map((item, index) => (
            <Reveal key={item.title} delay={index * 60}>
              <div className="group h-full rounded-2xl border border-ink/[0.07] bg-white p-5 transition duration-300 hover:border-ink/15 hover:shadow-[0_12px_30px_-12px_rgb(26_25_21/0.15)]">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-cream text-ink-soft transition-colors duration-300 group-hover:bg-clay-50 group-hover:text-clay">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]" aria-hidden="true">
                    <path d={item.icon} />
                  </svg>
                </span>
                <p className="mt-4 font-medium text-ink">{item.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                  {item.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionIntro
          eyebrow="How it works"
          title="From shelf to submitted in three steps."
        />

        <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
          <div
            aria-hidden
            className="absolute top-5 right-[16%] left-[16%] hidden h-px bg-gradient-to-r from-ink/5 via-ink/15 to-ink/5 md:block"
          />
          {STEPS.map((step, index) => (
            <Reveal key={step.title} delay={index * 120}>
              <div className="relative text-left md:text-center">
                <span className="relative grid h-10 w-10 place-items-center rounded-full border border-ink/10 bg-white text-sm font-semibold text-ink shadow-[0_1px_2px_rgb(26_25_21/0.06)] tabular-nums md:mx-auto">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <p className="display-heading mt-6 text-xl text-ink">
                  {step.title}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted md:mx-auto md:max-w-xs">
                  {step.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function MultiSite() {
  const outlets = [
    { name: "Harbour Street", value: "€18,420", ratio: 0.92, low: 3 },
    { name: "Old Town", value: "€14,075", ratio: 0.71, low: 7 },
    { name: "Riverside", value: "€11,960", ratio: 0.58, low: 12 },
    { name: "Airport kiosk", value: "€4,310", ratio: 0.34, low: 2 },
  ];

  return (
    <section
      id="multi-site"
      className="scroll-mt-20 bg-ink py-24 text-white sm:py-32"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1.15fr]">
        <Reveal>
          <p className="eyebrow text-clay-300">Multi-site</p>
          <h2 className="display-heading mt-4 text-4xl leading-[1.08] sm:text-5xl">
            One catalogue.
            <br />
            <span className="text-white/40">Every outlet.</span>
          </h2>
          <p className="mt-6 max-w-md leading-relaxed text-white/60">
            Run a single venue or a whole group. Share products and recipes
            across sites, keep prices and par levels local, and compare outlets
            side by side.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-white/75">
            {[
              "Group and outlet roles with server-side access control",
              "Switch between outlets or see the whole group at once",
              "Transfers keep both sides of a stock move in sync",
              "Per-outlet prices, par levels and supplier links",
            ].map((item) => (
              <li key={item} className="flex gap-3">
                <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0 text-sage-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
                {item}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={120}>
          <div className="rounded-2xl bg-white/[0.04] p-2 ring-1 ring-white/10">
            <div className="rounded-xl bg-white p-5 text-ink">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-ink-muted">Group overview</p>
                  <p className="display-heading mt-0.5 text-lg">
                    Outlet comparison
                  </p>
                </div>
                <span className="rounded-md border border-ink/10 px-2 py-1 text-[11px] text-ink-soft">
                  All outlets
                </span>
              </div>
              <div className="mt-5 divide-y divide-ink/[0.06]">
                {outlets.map((outlet) => (
                  <div
                    key={outlet.name}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1.1fr_1fr_auto_auto]"
                  >
                    <p className="text-sm font-medium">{outlet.name}</p>
                    <div className="order-last col-span-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.06] sm:order-none sm:col-span-1">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          outlet.ratio < 0.4
                            ? "bg-amber-400"
                            : outlet.ratio < 0.65
                              ? "bg-sage-300"
                              : "bg-sage",
                        )}
                        style={{ width: `${outlet.ratio * 100}%` }}
                      />
                    </div>
                    <p className="text-right text-sm font-semibold tabular-nums">
                      {outlet.value}
                    </p>
                    <span
                      className={cn(
                        "hidden rounded-md border px-1.5 py-0.5 text-[11px] font-medium tabular-nums sm:inline-block",
                        outlet.low > 10
                          ? "border-red-200/80 bg-red-50 text-red-700"
                          : "border-amber-200/80 bg-amber-50 text-amber-800",
                      )}
                    >
                      {outlet.low} low
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Principles() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionIntro
          eyebrow="Built for trust"
          title="Fast where it can be. Careful where it counts."
        />
        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-ink/[0.07] bg-ink/[0.07] md:grid-cols-3">
          {PRINCIPLES.map((item, index) => (
            <Reveal key={item.title} delay={index * 80} className="h-full">
              <div className="h-full bg-white p-7">
                <p className="text-sm font-semibold text-clay tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <p className="display-heading mt-4 text-lg text-ink">
                  {item.title}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {item.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-ink/[0.06] py-24 sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr]">
        <Reveal>
          <p className="eyebrow text-clay">FAQ</p>
          <h2 className="display-heading mt-3 text-3xl text-ink sm:text-4xl">
            Questions, answered.
          </h2>
          <p className="mt-4 max-w-sm text-ink-muted">
            Something else on your mind?{" "}
            <a
              href={`mailto:${BRAND.contactEmail}`}
              className="text-ink underline decoration-ink/20 underline-offset-4 transition-colors hover:decoration-ink"
            >
              Write to us
            </a>
            .
          </p>
        </Reveal>

        <Reveal delay={80}>
          <div className="divide-y divide-ink/[0.08] border-y border-ink/[0.08]">
            {FAQ.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left font-medium text-ink select-none [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="relative grid h-6 w-6 shrink-0 place-items-center rounded-full border border-ink/10 text-ink-muted transition-colors duration-300 group-open:border-ink group-open:bg-ink group-open:text-white">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="h-3 w-3 transition-transform duration-300 group-open:rotate-45" aria-hidden="true">
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                  </span>
                </summary>
                <p className="animate-page-in -mt-1 max-w-xl pb-5 text-sm leading-relaxed text-ink-muted">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="px-5 pb-24 sm:px-8 sm:pb-32">
      <Reveal>
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-cream px-6 py-16 text-center sm:px-12 sm:py-20">
          <div
            aria-hidden
            className="dot-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]"
          />
          <div className="relative">
            <h2 className="display-heading mx-auto max-w-2xl text-3xl text-ink sm:text-5xl sm:leading-[1.08]">
              Your next stock take could take minutes.
            </h2>
            <p className="mx-auto mt-5 max-w-md text-ink-muted">
              Bring your catalogue, invite your team and run your first count
              this week.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <ButtonLink href="/login" size="lg" className="group">
                Get started
                <Arrow />
              </ButtonLink>
              <ButtonLink
                href={`mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(`${BRAND.name} demo`)}`}
                size="lg"
                variant="secondary"
              >
                Talk to us
              </ButtonLink>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ---------------- Building blocks ---------------- */

function Arrow() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5"
      aria-hidden="true"
    >
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

function SectionIntro({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body?: string;
}) {
  return (
    <Reveal className="max-w-2xl">
      <p className="eyebrow text-clay">{eyebrow}</p>
      <h2 className="display-heading mt-3 text-3xl text-ink sm:text-[2.6rem] sm:leading-[1.1]">
        {title}
      </h2>
      {body ? (
        <p className="mt-4 max-w-xl leading-relaxed text-ink-muted">{body}</p>
      ) : null}
    </Reveal>
  );
}

function FeatureCard({
  title,
  body,
  children,
  className,
}: {
  title: string;
  body: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-ink/[0.07] bg-white transition duration-300 hover:border-ink/15 hover:shadow-[0_18px_40px_-18px_rgb(26_25_21/0.2)]",
        className,
      )}
    >
      <div className="relative flex min-h-52 flex-1 items-center justify-center overflow-hidden border-b border-ink/[0.06] bg-gradient-to-b from-cream/40 to-white p-6">
        <div className="w-full transition-transform duration-500 ease-out group-hover:-translate-y-1">
          {children}
        </div>
      </div>
      <div className="p-6">
        <p className="display-heading text-lg text-ink">{title}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
      </div>
    </div>
  );
}

/* ---------------- Feature illustrations ---------------- */

function MiniCard({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-ink/[0.08] bg-white p-3.5 shadow-[0_8px_24px_-12px_rgb(26_25_21/0.18)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function PhotoIllustration() {
  const detections = [
    { label: "Aperol 70cl", qty: "×6", conf: "96%" },
    { label: "Fever-Tree Tonic", qty: "×48", conf: "94%" },
    { label: "Unmatched: \"Limoncello\"", qty: "map", conf: null },
  ];
  return (
    <div aria-hidden className="mx-auto grid max-w-lg grid-cols-[0.8fr_1fr] items-center gap-4">
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-gradient-to-b from-[#2b2a24] to-[#1d1c18] shadow-[0_8px_24px_-12px_rgb(26_25_21/0.4)]">
        <div className="absolute inset-x-3 top-[30%] h-1 bg-[#5a4b3c]" />
        <div className="absolute inset-x-3 top-[64%] h-1 bg-[#5a4b3c]" />
        <div className="absolute top-[12%] left-4 flex items-end gap-1">
          {[26, 26, 26, 22].map((h, i) => (
            <span key={i} className="w-3 rounded-t bg-[#e8843c]/90" style={{ height: h }} />
          ))}
        </div>
        <div className="absolute top-[50%] left-4 flex items-end gap-1">
          {[18, 18, 18, 18, 18].map((h, i) => (
            <span key={i} className="w-2.5 rounded-t-sm bg-[#d9d4c4]/90" style={{ height: h }} />
          ))}
        </div>
        <div className="absolute top-[10%] left-3 h-[20%] w-[52%] rounded border border-sage-300" />
        <div className="absolute top-[46%] left-3 h-[18%] w-[60%] rounded border border-sage-300" />
        <div className="animate-scan absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent to-white/15">
          <div className="absolute inset-x-0 bottom-0 h-px bg-white/60" />
        </div>
      </div>
      <div className="space-y-2">
        {detections.map((d) => (
          <MiniCard key={d.label} className="flex items-center gap-2 p-2.5">
            <span
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                d.conf ? "bg-sage" : "bg-amber-400",
              )}
            />
            <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">
              {d.label}
            </p>
            <span className="text-[11px] font-semibold text-ink tabular-nums">
              {d.qty}
            </span>
          </MiniCard>
        ))}
      </div>
    </div>
  );
}

function WeightIllustration() {
  return (
    <div aria-hidden className="mx-auto max-w-[13rem]">
      <MiniCard>
        <p className="text-[11px] text-ink-muted">Gordon&rsquo;s Gin 1L</p>
        <p className="display-heading mt-1 text-3xl text-ink tabular-nums">
          412<span className="ml-1 text-base text-ink-muted">g</span>
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
          <div className="h-full w-[62%] rounded-full bg-clay transition-[width] duration-700 ease-out group-hover:w-[48%]" />
        </div>
        <div className="mt-2 flex justify-between text-[10px] text-ink-muted tabular-nums">
          <span>empty 540 g</span>
          <span className="font-medium text-ink">= 0.62 btl</span>
        </div>
      </MiniCard>
    </div>
  );
}

function MarginIllustration() {
  return (
    <div aria-hidden className="mx-auto max-w-[15rem] space-y-2">
      <MiniCard>
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-medium text-ink">Margherita</p>
          <p className="text-[11px] text-ink-muted tabular-nums">€14.00</p>
        </div>
        <div className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-ink/[0.06]">
          <div className="h-full w-[34%] bg-clay-300" />
          <div className="h-full flex-1 bg-sage" />
        </div>
        <div className="mt-2 flex justify-between text-[10px] tabular-nums">
          <span className="text-ink-muted">cost €4.76</span>
          <span className="font-semibold text-sage-700">66% margin</span>
        </div>
      </MiniCard>
      <MiniCard className="flex items-center gap-2 border-clay-100 p-2.5">
        <span className="h-1.5 w-1.5 rounded-full bg-clay" />
        <p className="text-[10px] text-ink-soft">
          Burrata <span className="font-semibold text-clay">+12%</span> since
          last invoice
        </p>
      </MiniCard>
    </div>
  );
}

function InvoiceIllustration() {
  const lines = [
    { item: "Burrata 125g", qty: "24", price: "€2.10", ok: true },
    { item: "San Marzano 2.5kg", qty: "6", price: "€7.85", ok: true },
    { item: "Basil, bunch", qty: "10", price: "€0.90", ok: true },
    { item: "Fior di latte 1kg", qty: "8", price: "€9.40", ok: false },
  ];
  return (
    <div aria-hidden className="mx-auto grid max-w-lg items-center gap-4 sm:grid-cols-[0.75fr_1fr]">
      <div className="hidden rotate-[-3deg] rounded-lg border border-ink/[0.08] bg-white p-4 shadow-[0_8px_24px_-12px_rgb(26_25_21/0.2)] transition-transform duration-500 group-hover:rotate-[-1deg] sm:block">
        <p className="text-[10px] font-semibold tracking-wide text-ink">
          INVOICE
        </p>
        <p className="text-[9px] text-ink-muted">Fresco Dairy Ltd · #20931</p>
        <div className="mt-3 space-y-1.5">
          {[80, 64, 72, 56, 68].map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <span className="h-1.5 rounded-full bg-ink/10" style={{ width: `${w}%` }} />
              <span className="h-1.5 w-6 rounded-full bg-ink/10" />
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-end">
          <span className="h-2 w-10 rounded-full bg-ink/20" />
        </div>
      </div>
      <MiniCard className="p-0">
        <div className="flex items-center justify-between border-b border-ink/[0.06] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-ink">Matched lines</p>
          <span className="rounded-md bg-sage-50 px-1.5 py-0.5 text-[10px] font-medium text-sage-800">
            3 of 4
          </span>
        </div>
        <ul className="divide-y divide-ink/[0.05]">
          {lines.map((line) => (
            <li key={line.item} className="flex items-center gap-2 px-3.5 py-2">
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  line.ok ? "bg-sage" : "bg-amber-400",
                )}
              />
              <span className="min-w-0 flex-1 truncate text-[11px] text-ink">
                {line.item}
              </span>
              <span className="text-[10px] text-ink-muted tabular-nums">
                {line.qty} × {line.price}
              </span>
            </li>
          ))}
        </ul>
      </MiniCard>
    </div>
  );
}
