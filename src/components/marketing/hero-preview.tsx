import { LogoMark } from "@/components/brand/marks";
import { cn } from "@/components/ui";

const SIDEBAR = [
  "Overview",
  "Stock takes",
  "Inventory",
  "Wastage",
  "Transfers",
  "Products",
  "Purchasing",
];

const LINES = [
  { name: "Aperol 70cl", sku: "SPR-014", qty: "6", unit: "btl", conf: 96 },
  { name: "Fever-Tree Tonic", sku: "MIX-102", qty: "48", unit: "ea", conf: 94 },
  { name: "Gordon's Gin 1L", sku: "SPR-031", qty: "0.62", unit: "btl", conf: 88, weighed: true },
  { name: "Prosecco DOC", sku: "WIN-207", qty: "11", unit: "btl", conf: 68 },
  { name: "Lime, fresh", sku: "FRU-009", qty: "2.4", unit: "kg", conf: 91 },
];

/* Bottle silhouettes for the shelf photo: [height %, width px, tone]. */
const BOTTLES: [number, number, string][] = [
  [78, 18, "bg-[#e8843c]"],
  [78, 18, "bg-[#e8843c]"],
  [62, 14, "bg-[#d9d4c4]"],
  [62, 14, "bg-[#d9d4c4]"],
  [62, 14, "bg-[#d9d4c4]"],
  [88, 20, "bg-[#5d7f6d]"],
  [70, 18, "bg-[#c9c18f]"],
  [70, 18, "bg-[#c9c18f]"],
];

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

export function HeroPreview() {
  return (
    <div className="relative" aria-hidden="true">
      <div className="dot-grid pointer-events-none absolute -inset-x-10 -inset-y-10 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_72%)]" />

      <div className="relative overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-[0_30px_80px_-24px_rgb(26_25_21/0.28),0_2px_6px_rgb(26_25_21/0.05)]">
        {/* Window chrome */}
        <div className="flex items-center gap-3 border-b border-ink/[0.07] bg-cream/70 px-4 py-2.5">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-ink/10" />
            <span className="h-2.5 w-2.5 rounded-full bg-ink/10" />
            <span className="h-2.5 w-2.5 rounded-full bg-ink/10" />
          </div>
          <p className="text-[11px] text-ink-muted">
            Stock takes <span className="mx-1 text-ink/25">/</span>
            <span className="text-ink-soft">ST-0142</span>
          </p>
        </div>

        <div className="flex">
          {/* Sidebar */}
          <div className="hidden w-40 shrink-0 border-r border-ink/[0.07] bg-cream/60 px-2.5 py-4 md:block">
            <LogoMark className="mb-5 ml-1.5 h-6 w-6" />
            <ul className="space-y-0.5">
              {SIDEBAR.map((item) => (
                <li
                  key={item}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-[11px]",
                    item === "Stock takes"
                      ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgb(26_25_21/0.06)] ring-1 ring-ink/[0.06]"
                      : "text-ink-muted",
                  )}
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Main */}
          <div className="min-w-0 flex-1 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] text-ink-muted">Bar · Harbour Street</p>
                <p className="display-heading mt-0.5 text-lg text-ink">
                  Friday close count
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                  Draft
                </span>
                <span className="rounded-md bg-ink px-2.5 py-1 text-[10px] font-medium text-white">
                  Submit count
                </span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-[0.9fr_1.4fr]">
              {/* Shelf photo with detections */}
              <div className="relative h-44 overflow-hidden rounded-lg bg-gradient-to-b from-[#2b2a24] to-[#1d1c18] sm:h-auto">
                <div className="absolute inset-x-3 bottom-[18%] flex items-end gap-1.5">
                  {BOTTLES.map(([h, w, tone], index) => (
                    <span
                      key={index}
                      className={cn("relative rounded-t-[5px] rounded-b-sm opacity-90", tone)}
                      style={{ height: `${h * 0.9}px`, width: `${w}px` }}
                    >
                      <span className="absolute inset-x-[30%] -top-2.5 h-3 rounded-t-sm bg-inherit" />
                      <span className="absolute inset-x-0.5 top-1/2 h-3 rounded-[2px] bg-white/35" />
                    </span>
                  ))}
                </div>
                <div className="absolute inset-x-0 bottom-[14%] h-1.5 bg-[#5a4b3c]" />

                {/* Detection boxes */}
                <div className="animate-row-in absolute bottom-[18%] left-2 h-[78px] w-[44px] rounded border border-sage-300" style={{ animationDelay: "200ms" }}>
                  <span className="absolute -top-4 left-0 rounded-sm bg-sage-300 px-1 text-[8px] font-semibold text-ink">
                    ×2
                  </span>
                </div>
                <div className="animate-row-in absolute bottom-[18%] left-[52px] h-[64px] w-[54px] rounded border border-sage-300" style={{ animationDelay: "550ms" }}>
                  <span className="absolute -top-4 left-0 rounded-sm bg-sage-300 px-1 text-[8px] font-semibold text-ink">
                    ×3
                  </span>
                </div>
                <div className="animate-row-in absolute bottom-[18%] left-[112px] h-[84px] w-[26px] rounded border border-clay-300" style={{ animationDelay: "900ms" }}>
                  <span className="absolute -top-4 left-0 rounded-sm bg-clay-300 px-1 text-[8px] font-semibold text-ink">
                    62%
                  </span>
                </div>

                <div className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent via-white/[0.07] to-white/20">
                  <div className="absolute inset-x-0 bottom-0 h-px bg-white/60" />
                </div>

                <span className="absolute top-2.5 left-2.5 rounded bg-black/40 px-1.5 py-0.5 text-[9px] font-medium text-white/80 backdrop-blur">
                  Back bar · photo 3
                </span>
              </div>

              {/* Count lines */}
              <div className="min-w-0">
                <div className="flex items-center justify-between border-b border-ink/[0.07] pb-2 text-[10px] font-medium tracking-wide text-ink-muted uppercase">
                  <span>Item</span>
                  <span>Counted</span>
                </div>
                <ul className="divide-y divide-ink/[0.05]">
                  {LINES.map((line, index) => {
                    const low = line.conf < 70;
                    return (
                      <li
                        key={line.sku}
                        className={cn(
                          "animate-row-in flex items-center gap-2.5 py-2",
                          low && "-mx-1.5 rounded-md bg-amber-50/70 px-1.5",
                        )}
                        style={{ animationDelay: `${300 + index * 350}ms` }}
                      >
                        <span
                          className={cn(
                            "grid h-4 w-4 shrink-0 place-items-center rounded-full",
                            low ? "bg-amber-100 text-amber-700" : "bg-sage-50 text-sage-700",
                          )}
                        >
                          {low ? <span className="text-[9px] font-bold">!</span> : <Check />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-medium text-ink">
                            {line.name}
                          </p>
                          <p className="text-[9px] text-ink-muted">
                            {line.sku}
                            {line.weighed ? " · weighed 412 g" : ` · ${line.conf}% match`}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-ink tabular-nums">
                          {line.qty}
                          <span className="ml-0.5 font-normal text-ink-muted">
                            {line.unit}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-lg border border-ink/[0.07] px-3 py-2.5">
              <p className="shrink-0 text-[11px] text-ink-muted">
                <span className="font-semibold text-ink tabular-nums">18</span> of 24 counted
              </p>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.06]">
                <div className="animate-bar-fill h-full w-3/4 rounded-full bg-sage" />
              </div>
              <p className="shrink-0 text-[11px] font-medium text-ink tabular-nums">€4,812</p>
            </div>
          </div>
        </div>
      </div>

      {/* Floating notifications */}
      <div className="animate-float absolute -bottom-16 -left-4 hidden w-60 rounded-xl border border-ink/[0.08] bg-white p-3.5 shadow-[0_16px_40px_-12px_rgb(26_25_21/0.25)] lg:block xl:-left-10">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-clay" />
          <p className="text-[11px] font-medium text-ink">Cost alert</p>
          <span className="ml-auto text-[10px] text-ink-muted">2m ago</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
          Burrata is up <span className="font-semibold text-clay">12%</span>.
          Margherita margin drops to 66%.
        </p>
      </div>

      <div
        className="animate-float absolute -top-5 -right-3 hidden w-52 rounded-xl border border-ink/[0.08] bg-white p-3.5 shadow-[0_16px_40px_-12px_rgb(26_25_21/0.25)] lg:block xl:-right-8"
        style={{ animationDelay: "-3s" }}
      >
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-sage" />
          <p className="text-[11px] font-medium text-ink">Below par</p>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
          Oat milk 1L · <span className="font-semibold text-ink tabular-nums">4</span> left
          at Harbour Street
        </p>
      </div>
    </div>
  );
}
