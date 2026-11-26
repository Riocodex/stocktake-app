"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  confirmSalesImportAction,
  previewSalesImportAction,
  type PosImportActionResult,
  upsertMappingFromImportAction,
} from "@/lib/actions/pos-imports";
import {
  DEFAULT_POS_CSV_COLUMN_MAP,
  POS_CSV_FIELDS,
  type PosCsvField,
} from "@/lib/pos-csv";
import { Button, Card } from "@/components/ui";

const initial: PosImportActionResult = { error: null };

const FIELD_LABELS: Record<PosCsvField, string> = {
  transactionId: "Transaction ID",
  transactionLineId: "Transaction line ID",
  transactionTimestamp: "Transaction timestamp",
  productId: "Product ID",
  productName: "Product name",
  quantity: "Quantity",
  transactionType: "Transaction type",
  originalTransactionReference: "Original transaction reference",
  unitSellingPrice: "Unit selling price",
  currency: "Currency",
};

export function ImportSalesForm({
  outlets,
  selectedOutletId,
  dishes,
  items,
}: {
  outlets: Array<{ id: string; name: string; isDemo: boolean }>;
  selectedOutletId: string | null;
  dishes: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string; sku: string }>;
}) {
  const router = useRouter();
  const [previewState, previewAction, previewPending] = useActionState(
    previewSalesImportAction,
    initial,
  );
  const [confirmState, confirmAction, confirmPending] = useActionState(
    confirmSalesImportAction,
    initial,
  );
  const [mapState, mapAction, mapPending] = useActionState(
    upsertMappingFromImportAction,
    initial,
  );
  const [outletId, setOutletId] = useState(selectedOutletId ?? "");
  const [batchId, setBatchId] = useState<string | null>(null);

  useEffect(() => {
    if (previewState.batchId) setBatchId(previewState.batchId);
  }, [previewState.batchId]);

  useEffect(() => {
    if (confirmState.process?.ok) router.refresh();
  }, [confirmState.process, router]);

  const groups = previewState.preview?.ok
    ? previewState.preview.groups
    : [];
  const unmapped = [
    ...new Set(groups.flatMap((g) => g.unmappedProductIds)),
  ];

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-display text-xl text-ink">Import sales CSV</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Generic CSV only — column mapping adapts different exports. Preview
            never writes inventory; confirm to process.
          </p>
        </div>

        <form action={previewAction} className="space-y-4">
          <input type="hidden" name="sourceProvider" value="CSV" />
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-ink-muted">Outlet</span>
              <select
                name="outletId"
                required
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
                className="w-full rounded-lg border border-ink/10 bg-white px-3 py-2"
              >
                <option value="">Select outlet…</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.isDemo ? " (sandbox)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-ink-muted">CSV file</span>
              <input
                type="file"
                name="file"
                accept=".csv,text/csv"
                required
                className="w-full text-sm"
              />
            </label>
          </div>

          <details className="rounded-lg border border-ink/10 p-3">
            <summary className="cursor-pointer text-sm font-medium text-ink">
              Column mapping
            </summary>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {POS_CSV_FIELDS.map((field) => (
                <label key={field} className="block text-xs">
                  <span className="mb-1 block text-ink-muted">
                    {FIELD_LABELS[field]}
                  </span>
                  <input
                    name={`map_${field}`}
                    defaultValue={DEFAULT_POS_CSV_COLUMN_MAP[field] ?? ""}
                    className="w-full rounded border border-ink/10 px-2 py-1.5"
                  />
                </label>
              ))}
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={previewPending}>
              {previewPending ? "Parsing…" : "Upload & preview"}
            </Button>
            <a
              href="/app/sales/csv-template"
              className="text-sm text-clay hover:underline"
            >
              Download example CSV template
            </a>
          </div>
          {previewState.error ? (
            <p className="text-sm text-danger">{previewState.error}</p>
          ) : null}
          {previewState.message ? (
            <p className="text-sm text-sage">{previewState.message}</p>
          ) : null}
          {previewState.preview?.ok &&
          previewState.preview.duplicateFileBatchId ? (
            <p className="text-sm text-warn">
              A previous import used the same file fingerprint (
              {previewState.preview.duplicateFileBatchId}). Duplicate
              transactions will not deduct stock twice.
            </p>
          ) : null}
        </form>
      </Card>

      {groups.length > 0 ? (
        <Card className="space-y-4 p-5">
          <h3 className="font-display text-lg text-ink">
            Preview ({groups.length} transactions)
          </h3>
          <div className="max-h-80 overflow-auto text-sm">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-ink/10 text-xs text-ink-muted">
                  <th className="py-2 pr-2">ID</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">Lines</th>
                  <th className="py-2 pr-2">Mapping</th>
                  <th className="py-2">Consumption</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={`${g.transactionType}-${g.externalId}`} className="border-b border-ink/[0.04]">
                    <td className="py-2 pr-2 font-medium">{g.externalId}</td>
                    <td className="py-2 pr-2">{g.transactionType}</td>
                    <td className="py-2 pr-2">
                      {g.lines
                        .map(
                          (l) =>
                            `${l.productName ?? l.externalProductId}×${l.quantitySold}`,
                        )
                        .join(", ")}
                    </td>
                    <td className="py-2 pr-2">{g.mappingStatus}</td>
                    <td className="py-2 text-ink-muted">
                      {g.consumptionPreview?.ok
                        ? g.consumptionPreview.consumptions
                            .map(
                              (c) =>
                                `${c.itemName} ${c.consumption}${c.unit}`,
                            )
                            .join("; ") || "—"
                        : g.consumptionPreview?.error ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {unmapped.length > 0 ? (
            <div className="space-y-3 rounded-lg border border-warn/30 bg-warn/5 p-4">
              <p className="text-sm font-medium text-ink">
                Resolve unmapped products before confirm (or they will go to
                Needs Review)
              </p>
              {unmapped.map((pid) => {
                const sample = groups
                  .flatMap((g) => g.lines)
                  .find((l) => l.externalProductId === pid);
                return (
                  <form
                    key={pid}
                    action={mapAction}
                    className="grid gap-2 md:grid-cols-4 md:items-end"
                  >
                    <input type="hidden" name="outletId" value={outletId} />
                    <input type="hidden" name="sourceProvider" value="CSV" />
                    <input type="hidden" name="externalProductId" value={pid} />
                    <input
                      type="hidden"
                      name="externalName"
                      value={sample?.productName ?? ""}
                    />
                    <div className="text-sm">
                      <p className="font-medium">{pid}</p>
                      <p className="text-ink-muted">
                        {sample?.productName ?? "—"}
                      </p>
                    </div>
                    <label className="text-xs">
                      Type
                      <select
                        name="targetType"
                        defaultValue="DISH"
                        className="mt-1 w-full rounded border border-ink/10 px-2 py-1.5"
                      >
                        <option value="DISH">Dish</option>
                        <option value="ITEM">Inventory item</option>
                      </select>
                    </label>
                    <label className="text-xs">
                      Dish
                      <select
                        name="dishId"
                        className="mt-1 w-full rounded border border-ink/10 px-2 py-1.5"
                      >
                        <option value="">—</option>
                        {dishes.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-end gap-2">
                      <label className="flex-1 text-xs">
                        Item
                        <select
                          name="itemId"
                          className="mt-1 w-full rounded border border-ink/10 px-2 py-1.5"
                        >
                          <option value="">—</option>
                          {items.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Button type="submit" size="sm" disabled={mapPending}>
                        Map
                      </Button>
                    </div>
                  </form>
                );
              })}
              {mapState.error ? (
                <p className="text-sm text-danger">{mapState.error}</p>
              ) : null}
              {mapState.message ? (
                <p className="text-sm text-sage">{mapState.message}</p>
              ) : null}
            </div>
          ) : null}

          {batchId ? (
            <form action={confirmAction} className="flex flex-wrap items-end gap-3 border-t border-ink/10 pt-4">
              <input type="hidden" name="batchId" value={batchId} />
              <label className="text-sm">
                <span className="mb-1 block text-ink-muted">
                  Default VOID preparation (never guessed)
                </span>
                <select
                  name="voidPreparation"
                  defaultValue="UNKNOWN"
                  className="rounded-lg border border-ink/10 px-3 py-2"
                >
                  <option value="UNKNOWN">Unknown → Needs Review</option>
                  <option value="BEFORE_PREP">Before preparation</option>
                  <option value="AFTER_PREP">After preparation</option>
                </select>
              </label>
              <Button type="submit" disabled={confirmPending}>
                {confirmPending ? "Processing…" : "Confirm import"}
              </Button>
              {confirmState.error ? (
                <p className="w-full text-sm text-danger">{confirmState.error}</p>
              ) : null}
              {confirmState.message ? (
                <p className="w-full text-sm text-sage">{confirmState.message}</p>
              ) : null}
            </form>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
