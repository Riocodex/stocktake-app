"use client";

import { useMemo, useState, useActionState } from "react";

import {
  RECONCILIATION_REASON_LABELS,
  RECONCILIATION_STATUS,
  RECONCILIATION_STATUS_LABELS,
  type ReconciliationStatus,
} from "@/lib/constants";
import {
  saveInvestigationAction,
  type InvestigationActionResult,
} from "@/lib/actions/stock-reconciliation";
import { formatMoney, formatQty } from "@/lib/format";
import type { MovementBreakdown } from "@/lib/stock-reconciliation";
import { Badge, Button, Card, cn } from "@/components/ui";

export type ReconciliationRow = {
  lineId: string | null;
  itemId: string;
  name: string;
  unit: string;
  countMethodLabel: string;
  expectedQty: number | null;
  countedQty: number | null;
  varianceQty: number | null;
  variancePercent: number | null;
  financialVariance: number | null;
  status: ReconciliationStatus;
  unitCostSnapshot: number | null;
  breakdown: MovementBreakdown | null;
  investigationReason: string | null;
  investigationNote: string | null;
  ledgerDiscrepancy: number | null;
  adjustedQty: number | null;
  interveningChange: number | null;
};

export type ReconciliationSummaryView = {
  totalProducts: number;
  counted: number;
  notCounted: number;
  matched: number;
  shortages: number;
  surpluses: number;
  requiresReview: number;
  totalShortageValue: number;
  totalSurplusValue: number;
  netFinancialVariance: number;
  unresolvedCosts: number;
};

type FilterKey =
  | "all"
  | "matched"
  | "shortages"
  | "surpluses"
  | "not_counted"
  | "review";

type SortKey = "name" | "shortage" | "abs_pct";

const INITIAL: InvestigationActionResult = { error: null };

function statusTone(status: ReconciliationStatus) {
  switch (status) {
    case RECONCILIATION_STATUS.MATCHED:
      return "sage" as const;
    case RECONCILIATION_STATUS.SHORTAGE:
      return "danger" as const;
    case RECONCILIATION_STATUS.SURPLUS:
      return "warn" as const;
    case RECONCILIATION_STATUS.UNRESOLVED:
      return "warn" as const;
    default:
      return "neutral" as const;
  }
}

function BreakdownBody({
  row,
  showFinancials,
}: {
  row: ReconciliationRow;
  showFinancials: boolean;
}) {
  const b = row.breakdown;
  if (!b) {
    return (
      <p className="text-sm text-ink-muted">
        Reconciliation details unavailable for this older count.
      </p>
    );
  }

  const rows: Array<{ label: string; value: string; tone?: string }> = [
    {
      label:
        b.openingSource === "PREVIOUS_STOCK_TAKE"
          ? `Opening (${b.previousStockTakeReference ?? "prior take"})`
          : b.openingSource === "RECORDED_BASELINE"
            ? "Recorded baseline"
            : "Opening (unavailable)",
      value:
        b.openingQty === null
          ? "—"
          : `${formatQty(b.openingQty)} ${row.unit}`,
    },
    {
      label: "Deliveries",
      value: `${b.deliveries >= 0 ? "+" : ""}${formatQty(b.deliveries)} ${row.unit}`,
    },
    {
      label: "Transfers in",
      value: `${b.transferIn >= 0 ? "+" : ""}${formatQty(b.transferIn)} ${row.unit}`,
    },
    {
      label: "Transfers out",
      value: `${formatQty(b.transferOut)} ${row.unit}`,
    },
    {
      label: "Sales consumption",
      value: `${formatQty(b.salesConsumption)} ${row.unit}`,
    },
    {
      label: "POS consumption reversals",
      value: `${(b.salesConsumptionReversal ?? 0) >= 0 ? "+" : ""}${formatQty(b.salesConsumptionReversal ?? 0)} ${row.unit}`,
    },
    {
      label: "Wastage",
      value: `${formatQty(b.wastage)} ${row.unit}`,
    },
    {
      label: "Manual adjustments",
      value: `${b.manualAdjustments >= 0 ? "+" : ""}${formatQty(b.manualAdjustments)} ${row.unit}`,
    },
    {
      label: "Expected",
      value: `${formatQty(row.expectedQty ?? b.recordedQty)} ${row.unit}`,
      tone: "font-semibold text-ink",
    },
    {
      label: "Physically counted",
      value:
        row.countedQty === null
          ? "Not counted"
          : `${formatQty(row.countedQty)} ${row.unit}`,
      tone: "font-semibold text-ink",
    },
  ];

  if (row.varianceQty !== null) {
    rows.push({
      label: "Variance",
      value: `${row.varianceQty > 0 ? "+" : ""}${formatQty(row.varianceQty)} ${row.unit}${
        row.variancePercent !== null
          ? ` (${row.variancePercent > 0 ? "+" : ""}${row.variancePercent}%)`
          : ""
      }`,
      tone:
        row.varianceQty < 0
          ? "font-semibold text-red-700"
          : row.varianceQty > 0
            ? "font-semibold text-amber-800"
            : "font-semibold text-sage-700",
    });
  }

  if (showFinancials) {
    rows.push({
      label: "Financial variance",
      value:
        row.financialVariance === null
          ? "Unresolved cost"
          : formatMoney(row.financialVariance),
    });
  }

  if (b.ledgerDiscrepancy && Math.abs(b.ledgerDiscrepancy) > 0.005) {
    rows.push({
      label: "Unexplained ledger discrepancy",
      value: `${formatQty(b.ledgerDiscrepancy)} ${row.unit}`,
      tone: "text-amber-800",
    });
  }

  return (
    <div className="space-y-4">
      {!b.historyComplete ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Movement history is incomplete
          {b.pendingPosCount > 0
            ? ` · ${b.pendingPosCount} pending/review POS sale(s)`
            : ""}
          {b.failedPosCount > 0 ? ` · ${b.failedPosCount} failed POS sale(s)` : ""}
          . Theoretical stock may be incomplete.
        </p>
      ) : null}

      <dl className="grid gap-2 sm:grid-cols-2">
        {rows.map((r) => (
          <div
            key={r.label}
            className="flex items-baseline justify-between gap-3 rounded-lg bg-cream/50 px-3 py-2"
          >
            <dt className="text-xs text-ink-muted">{r.label}</dt>
            <dd className={cn("text-sm tabular-nums", r.tone)}>{r.value}</dd>
          </div>
        ))}
      </dl>

      {b.posDetails.length > 0 ? (
        <details className="rounded-lg border border-ink/8 bg-white">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-ink">
            POS sales consumption detail ({formatQty(Math.abs(b.salesConsumption))}{" "}
            {row.unit})
          </summary>
          <ul className="divide-y divide-ink/6 border-t border-ink/6">
            {b.posDetails.map((d, idx) => (
              <li key={`${d.transactionId}-${idx}`} className="px-3 py-2 text-xs text-ink-soft">
                <p className="font-medium text-ink">
                  {d.soldProduct}
                  {d.quantitySold > 0 ? ` × ${formatQty(d.quantitySold)}` : ""}
                  {" → "}
                  {formatQty(d.ingredientQty)} {d.unit}
                </p>
                <p className="text-ink-muted">
                  {d.sourceProvider} · {d.externalId} ·{" "}
                  {new Date(d.transactionAt).toLocaleString("en-GB")}
                  {d.conversionNote ? ` · ${d.conversionNote}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {row.interveningChange !== null && row.adjustedQty !== null ? (
        <p className="text-xs text-ink-muted">
          After count: intervening {formatQty(row.interveningChange)} {row.unit} ·
          applied on submit {formatQty(row.adjustedQty)} {row.unit}. Count-time
          variance preserved.
        </p>
      ) : null}
    </div>
  );
}

function InvestigationForm({
  stockTakeId,
  lineId,
  editable,
}: {
  stockTakeId: string;
  lineId: string;
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(
    saveInvestigationAction,
    INITIAL,
  );
  if (!editable) return null;
  return (
    <form action={action} className="mt-3 space-y-2 rounded-lg border border-ink/8 bg-white p-3">
      <input type="hidden" name="stockTakeId" value={stockTakeId} />
      <input type="hidden" name="lineId" value={lineId} />
      <p className="text-xs font-medium text-ink">Investigation note</p>
      <p className="text-[11px] text-ink-muted">
        Manual explanation only — does not change stock or create wastage.
      </p>
      <select
        name="reason"
        required
        className="w-full rounded-lg border border-ink/12 bg-white px-3 py-2 text-sm"
        defaultValue=""
      >
        <option value="" disabled>
          Choose a reason
        </option>
        {Object.entries(RECONCILIATION_REASON_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <textarea
        name="note"
        rows={2}
        placeholder="Optional details"
        className="w-full rounded-lg border border-ink/12 bg-white px-3 py-2 text-sm"
      />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save note"}
      </Button>
      {state.error ? (
        <p className="text-xs text-red-700">{state.error}</p>
      ) : state.message ? (
        <p className="text-xs text-sage-700">{state.message}</p>
      ) : null}
    </form>
  );
}

export function ReconciliationPanel({
  stockTakeId,
  summary,
  rows,
  showFinancials,
  editable,
}: {
  stockTakeId: string;
  summary: ReconciliationSummaryView;
  rows: ReconciliationRow[];
  showFinancials: boolean;
  editable: boolean;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [openId, setOpenId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    let list = [...rows];
    switch (filter) {
      case "matched":
        list = list.filter((r) => r.status === RECONCILIATION_STATUS.MATCHED);
        break;
      case "shortages":
        list = list.filter((r) => r.status === RECONCILIATION_STATUS.SHORTAGE);
        break;
      case "surpluses":
        list = list.filter((r) => r.status === RECONCILIATION_STATUS.SURPLUS);
        break;
      case "not_counted":
        list = list.filter(
          (r) => r.status === RECONCILIATION_STATUS.NOT_COUNTED,
        );
        break;
      case "review":
        list = list.filter(
          (r) => r.status === RECONCILIATION_STATUS.UNRESOLVED,
        );
        break;
    }
    if (sort === "shortage") {
      list.sort(
        (a, b) => (a.financialVariance ?? 0) - (b.financialVariance ?? 0),
      );
    } else if (sort === "abs_pct") {
      list.sort(
        (a, b) =>
          Math.abs(b.variancePercent ?? 0) - Math.abs(a.variancePercent ?? 0),
      );
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [rows, filter, sort]);

  const filters: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "all", label: "All", count: summary.totalProducts },
    { key: "matched", label: "Matched", count: summary.matched },
    { key: "shortages", label: "Shortages", count: summary.shortages },
    { key: "surpluses", label: "Surpluses", count: summary.surpluses },
    { key: "not_counted", label: "Not counted", count: summary.notCounted },
    { key: "review", label: "Requires review", count: summary.requiresReview },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-clay">
          Reconciliation
        </p>
        <h2 className="mt-1 font-display text-2xl text-ink">
          Theoretical vs physical
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Expected stock is explained by prior counts and movements (including
          POS consumption already applied to inventory). Shortages are unexplained
          differences — not automatic theft or wastage.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Products" value={String(summary.totalProducts)} />
          <Stat label="Counted" value={String(summary.counted)} />
          <Stat label="Not counted" value={String(summary.notCounted)} />
          <Stat label="Matched" value={String(summary.matched)} />
          <Stat label="Shortages" value={String(summary.shortages)} tone="danger" />
          <Stat label="Surpluses" value={String(summary.surpluses)} tone="warn" />
          <Stat
            label="Requires review"
            value={String(summary.requiresReview)}
            tone="warn"
          />
          <Stat
            label="Unresolved costs"
            value={String(summary.unresolvedCosts)}
          />
        </div>

        {showFinancials ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat
              label="Total shortage value"
              value={formatMoney(summary.totalShortageValue)}
              tone="danger"
            />
            <Stat
              label="Total surplus value"
              value={formatMoney(summary.totalSurplusValue)}
              tone="warn"
            />
            <Stat
              label="Net financial variance"
              value={formatMoney(summary.netFinancialVariance)}
            />
          </div>
        ) : (
          <p className="mt-4 text-xs text-ink-muted">
            Detailed financial variance is limited to super admins.
          </p>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium transition",
              filter === f.key
                ? "bg-ink text-white"
                : "bg-white text-ink-soft ring-1 ring-ink/10 hover:bg-cream",
            )}
          >
            {f.label} ({f.count})
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink-muted">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-lg border border-ink/12 bg-white px-2 py-1.5 text-xs text-ink"
          >
            <option value="name">Name</option>
            <option value="shortage">Largest financial shortage</option>
            <option value="abs_pct">Largest |variance %|</option>
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-2xl border border-ink/[0.07] bg-white">
        <ul className="divide-y divide-ink/[0.06]">
          {filtered.map((row) => {
            const key = row.lineId ?? row.itemId;
            const open = openId === key;
            return (
              <li key={key} className="px-4 py-3">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-start gap-3 text-left"
                  onClick={() => setOpenId(open ? null : key)}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{row.name}</p>
                      <Badge tone={statusTone(row.status)}>
                        {RECONCILIATION_STATUS_LABELS[row.status]}
                      </Badge>
                      <span className="text-[11px] text-ink-muted">
                        {row.countMethodLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Expected{" "}
                      {row.expectedQty === null
                        ? "—"
                        : `${formatQty(row.expectedQty)} ${row.unit}`}
                      {" · "}
                      Counted{" "}
                      {row.countedQty === null
                        ? "—"
                        : `${formatQty(row.countedQty)} ${row.unit}`}
                      {row.varianceQty !== null
                        ? ` · Variance ${row.varianceQty > 0 ? "+" : ""}${formatQty(row.varianceQty)} ${row.unit}`
                        : ""}
                      {showFinancials && row.financialVariance !== null
                        ? ` · ${formatMoney(row.financialVariance)}`
                        : showFinancials &&
                            row.countedQty !== null &&
                            row.financialVariance === null
                          ? " · Cost unresolved"
                          : ""}
                    </p>
                    {row.investigationReason ? (
                      <p className="mt-1 text-xs text-ink-soft">
                        Note:{" "}
                        {RECONCILIATION_REASON_LABELS[
                          row.investigationReason as keyof typeof RECONCILIATION_REASON_LABELS
                        ] ?? row.investigationReason}
                        {row.investigationNote
                          ? ` — ${row.investigationNote}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-xs text-clay">
                    {open ? "Hide breakdown" : "Stock breakdown"}
                  </span>
                </button>
                {open ? (
                  <div className="mt-3 border-t border-ink/6 pt-3">
                    <BreakdownBody row={row} showFinancials={showFinancials} />
                    {row.lineId &&
                    (row.status === RECONCILIATION_STATUS.SHORTAGE ||
                      row.status === RECONCILIATION_STATUS.SURPLUS ||
                      row.status === RECONCILIATION_STATUS.UNRESOLVED) ? (
                      <InvestigationForm
                        stockTakeId={stockTakeId}
                        lineId={row.lineId}
                        editable={editable || true}
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "danger" | "warn";
}) {
  return (
    <div className="rounded-xl bg-cream/70 px-3 py-2">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-lg font-semibold tabular-nums text-ink",
          tone === "danger" && "text-red-700",
          tone === "warn" && "text-amber-800",
        )}
      >
        {value}
      </p>
    </div>
  );
}
