"use client";

import { useActionState, useState } from "react";

import {
  updateCountMethodAction,
  type InventoryActionResult,
} from "@/lib/actions/inventory";
import { Button } from "@/components/ui";

const INITIAL: InventoryActionResult = { error: null };

export function CountMethodForm({
  itemId,
  countMethod,
  weighKind,
  containerCapacity,
  containerUnit,
  unitsPerPack,
  bagWeight,
  bagWeightUnit,
  emptyBottleWeightG,
  fullBottleWeightG,
  calibrationNotes,
  calibratedLabel,
  tareWeightG,
  stockUnit,
}: {
  itemId: string;
  countMethod: string;
  weighKind: string | null;
  containerCapacity: number | null;
  containerUnit: string | null;
  unitsPerPack: number | null;
  bagWeight: number | null;
  bagWeightUnit: string | null;
  emptyBottleWeightG: number | null;
  fullBottleWeightG: number | null;
  calibrationNotes: string | null;
  calibratedLabel: string | null;
  tareWeightG: number | null;
  stockUnit: string;
}) {
  const [state, formAction, pending] = useActionState(
    updateCountMethodAction,
    INITIAL,
  );
  const initial =
    countMethod === "WEIGH"
      ? weighKind === "BULK"
        ? "WEIGH_BULK"
        : "WEIGH_LIQUID"
      : countMethod || "DIRECT";
  const [method, setMethod] = useState(initial);
  const bottle = method === "WEIGH_LIQUID";
  const bulk = method === "WEIGH_BULK";

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="itemId" value={itemId} />
      <p className="eyebrow text-ink-muted">Counting method</p>
      <p className="text-xs text-ink-muted">
        Used when an outlet counts this product. Stock stays in {stockUnit}. A
        count can override these sizes without changing this default.
      </p>
      {state.error ? (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>
      ) : null}
      {state.message ? (
        <p className="rounded-xl bg-white px-3 py-2 text-sm text-ink ring-1 ring-ink/10">
          {state.message}
        </p>
      ) : null}
      <label className="block text-[11px] font-semibold text-ink-soft">
        Preferred method
        <select
          name="countMethod"
          value={method}
          onChange={(event) => setMethod(event.target.value)}
          className="mt-1 block w-full max-w-xs rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
        >
          <option value="DIRECT">Direct count</option>
          <option value="PACK">Pack count</option>
          <option value="LIQUID">Liquid level</option>
          <option value="BULK">Bulk bag estimate</option>
          <option value="WEIGH_LIQUID">Weigh bottles</option>
          <option value="WEIGH_BULK">Weigh bulk</option>
        </select>
      </label>
      {method === "PACK" ? (
        <label className="block text-[11px] font-semibold text-ink-soft">
          Units per pack ({stockUnit})
          <input
            name="defaultUnitsPerPack"
            type="number"
            min="0"
            step="0.01"
            defaultValue={unitsPerPack ?? ""}
            className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
          />
        </label>
      ) : (
        <input type="hidden" name="defaultUnitsPerPack" value={unitsPerPack ?? ""} />
      )}
      {method === "LIQUID" || bottle ? (
        <div className="flex flex-wrap gap-3">
          <label className="text-[11px] font-semibold text-ink-soft">
            Container capacity
            <input
              name="defaultContainerCapacity"
              type="number"
              min="0"
              step="0.01"
              defaultValue={containerCapacity ?? ""}
              className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            />
          </label>
          <label className="text-[11px] font-semibold text-ink-soft">
            Unit
            <select
              name="defaultContainerUnit"
              defaultValue={containerUnit || "L"}
              className="mt-1 block rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            >
              <option value="ml">ml</option>
              <option value="L">L</option>
            </select>
          </label>
        </div>
      ) : (
        <>
          <input type="hidden" name="defaultContainerCapacity" value={containerCapacity ?? ""} />
          <input type="hidden" name="defaultContainerUnit" value={containerUnit || "L"} />
        </>
      )}
      {method === "BULK" || bulk ? (
        <div className="flex flex-wrap gap-3">
          <label className="text-[11px] font-semibold text-ink-soft">
            Bag weight
            <input
              name="defaultBagWeight"
              type="number"
              min="0"
              step="0.01"
              defaultValue={bagWeight ?? ""}
              className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            />
          </label>
          <label className="text-[11px] font-semibold text-ink-soft">
            Unit
            <select
              name="defaultBagWeightUnit"
              defaultValue={bagWeightUnit || "kg"}
              className="mt-1 block rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            >
              <option value="g">g</option>
              <option value="kg">kg</option>
            </select>
          </label>
        </div>
      ) : (
        <>
          <input type="hidden" name="defaultBagWeight" value={bagWeight ?? ""} />
          <input type="hidden" name="defaultBagWeightUnit" value={bagWeightUnit || "kg"} />
        </>
      )}
      {bottle ? (
        <div className="space-y-3 rounded-2xl bg-cream/70 p-3">
          <p className="text-[11px] text-ink-soft">
            Weigh one empty bottle and one full bottle with the same cap or
            pourer that will be on the bottle during a count. If a pourer is
            added later, calibrate again. These weights are not guessed from
            the product name.
          </p>
          <div className="flex flex-wrap gap-3">
            <label className="text-[11px] font-semibold text-ink-soft">
              Empty bottle (g)
              <input
                name="emptyBottleWeightG"
                type="number"
                min="0"
                step="0.1"
                defaultValue={emptyBottleWeightG ?? ""}
                className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="text-[11px] font-semibold text-ink-soft">
              Full bottle (g)
              <input
                name="fullBottleWeightG"
                type="number"
                min="0"
                step="0.1"
                defaultValue={fullBottleWeightG ?? ""}
                className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>
          <label className="block text-[11px] font-semibold text-ink-soft">
            Calibration notes
            <input
              name="calibrationNotes"
              type="text"
              maxLength={400}
              defaultValue={calibrationNotes ?? ""}
              placeholder="Cap on, no pourer"
              className="mt-1 block w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            />
          </label>
          {calibratedLabel ? (
            <p className="text-[11px] text-ink-muted">Last calibrated {calibratedLabel}</p>
          ) : null}
        </div>
      ) : (
        <>
          <input type="hidden" name="emptyBottleWeightG" value={emptyBottleWeightG ?? ""} />
          <input type="hidden" name="fullBottleWeightG" value={fullBottleWeightG ?? ""} />
          <input type="hidden" name="calibrationNotes" value={calibrationNotes ?? ""} />
        </>
      )}
      {bulk ? (
        <label className="block text-[11px] font-semibold text-ink-soft">
          Empty container (g)
          <input
            name="defaultTareWeightG"
            type="number"
            min="0"
            step="0.1"
            defaultValue={tareWeightG ?? ""}
            className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
          />
          <span className="mt-1 block font-normal text-ink-muted">
            Subtracted only from a gross reading. A tared scale reading is the
            ingredient itself.
          </span>
        </label>
      ) : (
        <input type="hidden" name="defaultTareWeightG" value={tareWeightG ?? ""} />
      )}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save counting defaults"}
      </Button>
    </form>
  );
}
