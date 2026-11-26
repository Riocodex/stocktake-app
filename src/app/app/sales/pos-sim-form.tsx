"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";

import {
  confirmPosSaleAction,
  previewPosSaleAction,
  resetPosDemoAction,
  setupPosDemoAction,
  type PosSimActionResult,
} from "@/lib/actions/pos-sales";
import { POS_MAPPING_TARGET } from "@/lib/constants";
import { formatQty } from "@/lib/format";
import { Badge, Button, Card } from "@/components/ui";

const INITIAL: PosSimActionResult = { error: null };

type OutletOption = {
  id: string;
  name: string;
  isDemo: boolean;
};

type CatalogueDish = {
  id: string;
  name: string;
  category: string;
  ingredientCount: number;
};

type CatalogueItem = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  stockQty: number;
};

type MappedProduct = {
  mappingId: string;
  externalProductId: string;
  externalName: string;
  targetType: string;
  quantityPerSale: number;
  dish: { id: string; name: string; category: string } | null;
  item: { id: string; name: string; unit: string } | null;
};

type StockRow = {
  itemId: string;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
};

type SelectedLine = {
  key: string;
  externalProductId: string;
  productName: string;
  quantitySold: number;
  /** Null = resolve via PosProductMapping for this external id. */
  targetType: "DISH" | "ITEM" | null;
  dishId: string | null;
  itemId: string | null;
  quantityPerSale: number;
};

export function PosSimForm({
  outlets,
  selectedOutletId,
  selectedOutletName,
  selectedOutletIsDemo,
  dishes,
  items,
  mappedProducts,
  stock,
  isSuper,
  demoReady,
}: {
  outlets: OutletOption[];
  selectedOutletId: string | null;
  selectedOutletName: string | null;
  selectedOutletIsDemo: boolean;
  dishes: CatalogueDish[];
  items: CatalogueItem[];
  mappedProducts: MappedProduct[];
  stock: StockRow[];
  isSuper: boolean;
  demoReady: boolean;
}) {
  const router = useRouter();
  const [previewState, previewAction, previewPending] = useActionState(
    previewPosSaleAction,
    INITIAL,
  );
  const [confirmState, confirmAction, confirmPending] = useActionState(
    confirmPosSaleAction,
    INITIAL,
  );
  const [setupPending, startSetup] = useTransition();
  const [resetPending, startReset] = useTransition();
  const [banner, setBanner] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [qtyByKey, setQtyByKey] = useState<Record<string, string>>({});
  const [catalogFilter, setCatalogFilter] = useState("");

  const selectedLines = useMemo(() => {
    const lines: SelectedLine[] = [];

    for (const dish of dishes) {
      const key = `dish:${dish.id}`;
      const qty = Number(qtyByKey[key] ?? 0);
      if (!(qty > 0)) continue;
      lines.push({
        key,
        externalProductId: `SIM-DISH-${dish.id}`,
        productName: dish.name,
        quantitySold: qty,
        targetType: "DISH",
        dishId: dish.id,
        itemId: null,
        quantityPerSale: 1,
      });
    }

    for (const item of items) {
      const key = `item:${item.id}`;
      const qty = Number(qtyByKey[key] ?? 0);
      if (!(qty > 0)) continue;
      lines.push({
        key,
        externalProductId: `SIM-ITEM-${item.id}`,
        productName: item.name,
        quantitySold: qty,
        targetType: "ITEM",
        dishId: null,
        itemId: item.id,
        quantityPerSale: 1,
      });
    }

    for (const product of mappedProducts) {
      const key = `map:${product.externalProductId}`;
      const qty = Number(qtyByKey[key] ?? 0);
      if (!(qty > 0)) continue;
      // Resolve through the stored PosProductMapping (targetType left null).
      lines.push({
        key,
        externalProductId: product.externalProductId,
        productName: product.externalName,
        quantitySold: qty,
        targetType: null,
        dishId: null,
        itemId: null,
        quantityPerSale: product.quantityPerSale,
      });
    }

    return lines;
  }, [dishes, items, mappedProducts, qtyByKey]);

  // Mapped products already covered by direct catalogue selection should not
  // double-appear as separate qty inputs when they point at the same dish/item.
  // We still list mappings separately below for POS-id driven sales.

  const preview =
    previewState.preview && previewState.preview.ok
      ? previewState.preview
      : null;

  useEffect(() => {
    if (confirmState.message && !confirmState.error) {
      setBanner(confirmState.message);
      setBannerError(null);
      setQtyByKey({});
      router.refresh();
    } else if (confirmState.error) {
      setBannerError(confirmState.error);
      setBanner(null);
    }
  }, [confirmState, router]);

  useEffect(() => {
    if (previewState.error) {
      setBannerError(previewState.error);
      setBanner(null);
    } else if (previewState.message) {
      setBanner(previewState.message);
      setBannerError(null);
    }
  }, [previewState]);

  function switchOutlet(outletId: string) {
    const params = new URLSearchParams();
    if (outletId) params.set("outlet", outletId);
    router.push(`/app/sales?${params.toString()}`);
  }

  function runSetup() {
    setBanner(null);
    setBannerError(null);
    startSetup(async () => {
      const result = await setupPosDemoAction();
      if (result.error) setBannerError(result.error);
      else setBanner(result.message ?? "Demo sandbox ready.");
      router.refresh();
    });
  }

  function runReset() {
    if (
      !window.confirm(
        "Reset only the optional POS demo sandbox?\n\nExisting (non-demo) outlet inventory will NOT be changed.",
      )
    ) {
      return;
    }
    setBanner(null);
    setBannerError(null);
    startReset(async () => {
      const result = await resetPosDemoAction();
      if (result.error) setBannerError(result.error);
      else setBanner(result.message ?? "Demo sandbox cleared.");
      router.refresh();
    });
  }

  function confirmApply(e: React.FormEvent<HTMLFormElement>) {
    if (!selectedOutletId || selectedLines.length === 0) {
      e.preventDefault();
      return;
    }
    const ok = window.confirm(
      `Apply this SIMULATION sale to “${selectedOutletName}”?\n\n` +
        `This will permanently deduct ingredients from that outlet’s live inventory.\n` +
        `Preview-only mode does not change stock.\n\n` +
        `The transaction will be labelled SIMULATION (not real POS revenue).`,
    );
    if (!ok) {
      e.preventDefault();
      return;
    }
    const form = e.currentTarget;
    const input = form.elements.namedItem("confirmApply") as HTMLInputElement;
    if (input) input.value = "1";
  }

  const filter = catalogFilter.trim().toLowerCase();
  const filteredDishes = dishes.filter(
    (d) =>
      !filter ||
      d.name.toLowerCase().includes(filter) ||
      d.category.toLowerCase().includes(filter),
  );
  const filteredItems = items.filter(
    (i) =>
      !filter ||
      i.name.toLowerCase().includes(filter) ||
      i.sku.toLowerCase().includes(filter),
  );

  function lineHiddenFields(prefix: string, lines: SelectedLine[]) {
    return lines.map((line) => (
      <span key={`${prefix}-${line.key}`}>
        <input
          type="hidden"
          name="externalProductId"
          value={line.externalProductId}
        />
        <input type="hidden" name="productName" value={line.productName} />
        <input type="hidden" name="quantitySold" value={line.quantitySold} />
        <input
          type="hidden"
          name="targetType"
          value={line.targetType ?? ""}
        />
        <input type="hidden" name="dishId" value={line.dishId ?? ""} />
        <input type="hidden" name="itemId" value={line.itemId ?? ""} />
        <input
          type="hidden"
          name="quantityPerSale"
          value={line.quantityPerSale}
        />
      </span>
    ));
  }

  return (
    <div className="space-y-6">
      {isSuper ? (
        <Card className="border-dashed border-ink/15 bg-cream/40 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-ink-muted">
                Optional sandbox
              </p>
              <h2 className="mt-1 font-display text-lg text-ink">
                Isolated POS demo environment
              </h2>
              <p className="mt-1 max-w-xl text-sm text-ink-muted">
                Not required. Existing outlets and catalogue are the primary
                options. Setup/reset never modify non-demo inventory.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={runSetup}
                disabled={setupPending}
              >
                {setupPending
                  ? "Setting up…"
                  : demoReady
                    ? "Refresh sandbox"
                    : "Set up sandbox"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={runReset}
                disabled={resetPending || !demoReady}
              >
                {resetPending ? "Resetting…" : "Reset sandbox"}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {banner ? (
        <div className="rounded-lg border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-800">
          {banner}
        </div>
      ) : null}
      {bannerError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {bannerError}
        </div>
      ) : null}

      <Card className="overflow-hidden p-0">
        <div className="border-b border-ink/[0.06] bg-gradient-to-br from-cream to-white px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="clay">SIMULATION</Badge>
            {selectedOutletIsDemo ? (
              <Badge tone="warn">Sandbox outlet</Badge>
            ) : (
              <Badge tone="neutral">Existing inventory</Badge>
            )}
          </div>
          <h2 className="mt-2 font-display text-2xl text-ink">
            Simulate a POS sale
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Select an authorized outlet and existing dishes or inventory items.
            <strong className="font-medium text-ink"> Preview only</strong> never
            changes stock.{" "}
            <strong className="font-medium text-ink">Apply simulated sale</strong>{" "}
            deducts live OutletStock after explicit confirmation.
          </p>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="block text-sm text-ink-soft">
              Outlet
              {outlets.length > 1 ? (
                <select
                  className="mt-1 block min-w-[16rem] rounded-lg border border-ink/12 bg-white px-3 py-2 text-ink"
                  value={selectedOutletId ?? ""}
                  onChange={(e) => switchOutlet(e.target.value)}
                >
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.isDemo ? " (sandbox)" : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="mt-1 font-medium text-ink">
                  {selectedOutletName ?? "No outlet assigned"}
                </p>
              )}
            </label>
            <label className="block min-w-[12rem] flex-1 text-sm text-ink-soft">
              Filter catalogue
              <input
                type="search"
                value={catalogFilter}
                onChange={(e) => setCatalogFilter(e.target.value)}
                placeholder="Search dishes or items"
                className="mt-1 w-full rounded-lg border border-ink/12 bg-white px-3 py-2 text-ink"
              />
            </label>
          </div>
        </div>

        {!selectedOutletId ? (
          <p className="px-5 py-8 text-sm text-ink-muted">
            Choose an outlet you are authorized to access.
          </p>
        ) : (
          <>
            <div className="border-b border-ink/[0.05] px-5 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Existing dishes
              </p>
            </div>
            <div className="divide-y divide-ink/[0.05]">
              {filteredDishes.length === 0 ? (
                <p className="px-5 py-4 text-sm text-ink-muted">
                  No dishes in the catalogue for this view.
                </p>
              ) : (
                filteredDishes.map((dish) => {
                  const key = `dish:${dish.id}`;
                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-ink">{dish.name}</p>
                          <Badge tone="sage">Recipe dish</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {dish.category} · {dish.ingredientCount} ingredient
                          {dish.ingredientCount === 1 ? "" : "s"}
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-ink-soft">
                        Qty sold
                        <input
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={qtyByKey[key] ?? ""}
                          onChange={(e) =>
                            setQtyByKey((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          className="w-24 rounded-lg border border-ink/12 bg-white px-3 py-2 text-ink"
                        />
                      </label>
                    </div>
                  );
                })
              )}
            </div>

            <div className="border-b border-t border-ink/[0.05] px-5 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Direct-sold inventory items
              </p>
            </div>
            <div className="divide-y divide-ink/[0.05]">
              {filteredItems.length === 0 ? (
                <p className="px-5 py-4 text-sm text-ink-muted">
                  No active inventory items for this outlet view.
                </p>
              ) : (
                filteredItems.map((item) => {
                  const key = `item:${item.id}`;
                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-ink">{item.name}</p>
                          <Badge tone="neutral">Direct item</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {item.sku} · on hand {formatQty(item.stockQty)}{" "}
                          {item.unit}
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-ink-soft">
                        Qty sold
                        <input
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={qtyByKey[key] ?? ""}
                          onChange={(e) =>
                            setQtyByKey((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          className="w-24 rounded-lg border border-ink/12 bg-white px-3 py-2 text-ink"
                        />
                      </label>
                    </div>
                  );
                })
              )}
            </div>

            {mappedProducts.length > 0 ? (
              <>
                <div className="border-b border-t border-ink/[0.05] px-5 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                    Explicit POS product mappings
                  </p>
                </div>
                <div className="divide-y divide-ink/[0.05]">
                  {mappedProducts.map((product) => {
                    const key = `map:${product.externalProductId}`;
                    const isDish =
                      product.targetType === POS_MAPPING_TARGET.DISH;
                    return (
                      <div
                        key={key}
                        className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-ink">
                              {product.externalName}
                            </p>
                            <Badge tone={isDish ? "sage" : "neutral"}>
                              {product.externalProductId}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Mapped to{" "}
                            {isDish
                              ? product.dish?.name
                              : product.item?.name}
                          </p>
                        </div>
                        <label className="flex items-center gap-2 text-sm text-ink-soft">
                          Qty sold
                          <input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={qtyByKey[key] ?? ""}
                            onChange={(e) =>
                              setQtyByKey((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-24 rounded-lg border border-ink/12 bg-white px-3 py-2 text-ink"
                          />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] bg-cream/40 px-5 py-4">
              <p className="text-sm text-ink-muted">
                {selectedLines.length === 0
                  ? "Enter quantities to build a sale."
                  : `${selectedLines.length} product line${selectedLines.length === 1 ? "" : "s"} selected.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <form action={previewAction}>
                  <input
                    type="hidden"
                    name="outletId"
                    value={selectedOutletId}
                  />
                  {lineHiddenFields("p", selectedLines)}
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={previewPending || selectedLines.length === 0}
                  >
                    {previewPending ? "Previewing…" : "Preview only"}
                  </Button>
                </form>
                <form action={confirmAction} onSubmit={confirmApply}>
                  <input
                    type="hidden"
                    name="outletId"
                    value={selectedOutletId}
                  />
                  <input type="hidden" name="confirmApply" value="0" />
                  <input
                    type="hidden"
                    name="note"
                    value="Simulated POS sale — labelled SIMULATION, not real revenue"
                  />
                  {lineHiddenFields("c", selectedLines)}
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={confirmPending || selectedLines.length === 0}
                  >
                    {confirmPending
                      ? "Applying…"
                      : "Apply simulated sale"}
                  </Button>
                </form>
              </div>
            </div>
          </>
        )}
      </Card>

      {preview ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h3 className="font-display text-xl text-ink">
              Ingredient consumption preview
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Against {preview.outletName} OutletStock. Stock is unchanged until
              you apply the sale.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-cream/70 text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Ingredient</th>
                  <th className="px-5 py-3 font-medium">Before</th>
                  <th className="px-5 py-3 font-medium">Consumption</th>
                  <th className="px-5 py-3 font-medium">After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.05]">
                {preview.consumptions.map((row) => (
                  <tr key={row.itemId} className="bg-white">
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink">{row.itemName}</p>
                      <p className="text-xs text-ink-muted">{row.itemSku}</p>
                    </td>
                    <td className="px-5 py-3 text-ink-soft">
                      {formatQty(row.quantityBefore)} {row.unit}
                    </td>
                    <td className="px-5 py-3 font-medium text-clay">
                      {formatQty(row.consumption)} {row.unit}
                    </td>
                    <td className="px-5 py-3 text-ink">
                      {formatQty(row.quantityAfter)} {row.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {confirmState.process?.ok ? (
        <Card className="border-sage-200 bg-sage-50/50 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="sage">Applied</Badge>
            <Badge tone="clay">SIMULATION</Badge>
            {confirmState.transactionId ? (
              <a
                href={`/app/sales/${confirmState.transactionId}`}
                className="text-sm font-medium text-clay hover:underline"
              >
                View transaction
              </a>
            ) : null}
          </div>
          <h3 className="mt-2 font-display text-xl text-ink">
            Inventory updated for {selectedOutletName}
          </h3>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-soft">
            {confirmState.process.consumptions.map((row) => (
              <li key={row.itemId}>
                {row.itemName}: {formatQty(row.quantityBefore)} →{" "}
                {formatQty(row.quantityAfter)} {row.unit} (−
                {formatQty(row.consumption)})
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {selectedOutletId && stock.length > 0 ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h3 className="font-display text-xl text-ink">
              Current outlet stock
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Live on-record quantities for {selectedOutletName}.
            </p>
          </div>
          <div className="grid gap-0 sm:grid-cols-2 lg:grid-cols-3">
            {stock.slice(0, 24).map((row) => (
              <div
                key={row.itemId}
                className="border-b border-r border-ink/[0.05] px-5 py-3"
              >
                <p className="text-sm font-medium text-ink">{row.name}</p>
                <p className="mt-0.5 text-lg text-ink">
                  {formatQty(row.quantity)}{" "}
                  <span className="text-sm text-ink-muted">{row.unit}</span>
                </p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
