"use client";

import { useMemo, useState, useTransition } from "react";

import { Button, cn } from "@/components/ui";
import { saveMeasurementAction } from "@/lib/actions/stock";
import { formatMoney, formatQty, formatSigned } from "@/lib/format";
import {
  COUNT_METHODS,
  LEVEL_PERCENTS,
  calculateStockMeasure,
  defaultSizeForMethod,
  isCountMethod,
  preferredCountMethod,
  reviewVariance,
  roundStockQty,
  type CountMethod,
  type OpenedEntry,
  type WeightSnapshot,
} from "@/lib/stock-measure";
import { WeightFields } from "./weight-fields";

export type CountItem = {
  id: string;
  name: string;
  unit: string;
  onRecord: number;
  unitPrice: number;
  countMethod: string;
  savedMethod?: string | null;
  weighKind: string | null;
  defaultContainerCapacity: number | null;
  defaultContainerUnit: string | null;
  defaultUnitsPerPack: number | null;
  defaultBagWeight: number | null;
  defaultBagWeightUnit: string | null;
  emptyBottleWeightG: number | null;
  fullBottleWeightG: number | null;
  calibrationNotes: string | null;
  calibratedAt: string | null;
  defaultTareWeightG: number | null;
  countedQty: number | null;
  measureQuality: string | null;
  fullCount: number | null;
  measureSize: number | null;
  measureSizeUnit: string | null;
  looseQty: number | null;
  opened: OpenedEntry[];
  weight: WeightSnapshot | null;
};

function Vessel({
  percent,
  shape,
}: {
  percent: number;
  shape: "bottle" | "bag";
}) {
  return (
    <div
      className={cn(
        "relative h-16 w-8 overflow-hidden border-2 border-ink/25 bg-white",
        shape === "bottle" ? "rounded-t-md rounded-b-full" : "rounded-md",
      )}
      aria-hidden
    >
      <div
        className="absolute inset-x-0 bottom-0 bg-clay/80"
        style={{ height: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </div>
  );
}

function LevelPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (percent: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Fill level">
      {LEVEL_PERCENTS.map((level) => (
        <button
          key={level}
          type="button"
          onClick={() => onChange(level)}
          className={cn(
            "min-h-8 rounded-full px-2 py-1 text-[11px] font-semibold",
            value === level ? "bg-ink text-cream" : "bg-cream text-ink",
          )}
        >
          {level}%
        </button>
      ))}
    </div>
  );
}

function whole(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function CountFields({
  stockTakeId,
  item,
  onChanged,
  variant = "panel",
}: {
  stockTakeId: string;
  item: CountItem;
  onChanged: () => void;
  variant?: "inline" | "panel";
}) {
  const productMethod = preferredCountMethod(item.countMethod);
  const savedMethod = isCountMethod(item.savedMethod ?? "")
    ? (item.savedMethod as CountMethod)
    : null;
  const defaults = defaultSizeForMethod(savedMethod ?? productMethod, item);
  const savedStructured =
    item.measureQuality === "COUNTED" ||
    item.measureQuality === "ESTIMATED" ||
    item.measureQuality === "WEIGHED";

  const [method, setMethod] = useState<CountMethod | "MANUAL">(
    item.measureQuality === "MANUAL" ? "MANUAL" : (savedMethod ?? productMethod),
  );
  const [quantity, setQuantity] = useState(
    item.countedQty !== null ? String(item.countedQty) : "",
  );
  const [fullCount, setFullCount] = useState(
    String(item.fullCount ?? 0),
  );
  const [size, setSize] = useState(
    item.measureSize !== null && savedStructured
      ? String(item.measureSize)
      : defaults.size !== null
        ? String(defaults.size)
        : "",
  );
  const [sizeUnit, setSizeUnit] = useState(
    item.measureSizeUnit || defaults.sizeUnit || item.unit,
  );
  const [loose, setLoose] = useState(String(item.looseQty ?? 0));
  const [opened, setOpened] = useState<OpenedEntry[]>(
    item.opened.length > 0 ? item.opened : [],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const activeMethod: CountMethod =
    method === "MANUAL" ? productMethod : method;
  const shape = activeMethod === COUNT_METHODS.BULK ? "bag" : "bottle";

  function chooseMethod(next: CountMethod | "MANUAL") {
    setMethod(next);
    if (next === "MANUAL" || next === COUNT_METHODS.DIRECT || next === COUNT_METHODS.WEIGHT) {
      return;
    }
    const nextDefaults = defaultSizeForMethod(next, item);
    if (nextDefaults.size !== null) setSize(String(nextDefaults.size));
    if (nextDefaults.sizeUnit) setSizeUnit(nextDefaults.sizeUnit);
    setOpened([]);
  }

  const preview = useMemo(() => {
    return calculateStockMeasure({
      method,
      stockUnit: item.unit,
      quantity: quantity === "" ? null : Number(quantity),
      fullCount: whole(fullCount),
      size: size === "" ? null : Number(size),
      sizeUnit,
      looseQty: whole(loose),
      opened,
    });
  }, [method, item.unit, quantity, fullCount, size, sizeUnit, loose, opened]);

  const variance =
    preview.ok
      ? reviewVariance(item.onRecord, roundStockQty(preview.countedQty), item.unitPrice)
      : null;

  const sizeOverridden =
    method !== "MANUAL" &&
    defaults.size !== null &&
    size !== "" &&
    Math.abs(Number(size) - defaults.size) > 0.0001;

  function save() {
    setError(null);
    const formData = new FormData();
    formData.set("stockTakeId", stockTakeId);
    formData.set("itemId", item.id);
    formData.set("method", method);
    formData.set("quantity", quantity);
    formData.set("fullCount", fullCount || "0");
    formData.set("size", size);
    formData.set("sizeUnit", sizeUnit);
    formData.set("looseQty", loose || "0");
    formData.set(
      "openedJson",
      JSON.stringify(
        opened.map((entry) => ({
          percent: entry.percent,
          capacity: entry.capacity ?? null,
          capacityUnit: entry.capacityUnit ?? null,
        })),
      ),
    );
    startTransition(async () => {
      const result = await saveMeasurementAction({ error: null }, formData);
      if (result.error) setError(result.error);
      else onChanged();
    });
  }

  const simple = method === "MANUAL" || method === COUNT_METHODS.DIRECT;

  if (variant === "inline" && simple) {
    return (
      <div className="flex items-center gap-2">
        <input
          type="number"
          min="0"
          step="0.01"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          onBlur={() => {
            if (quantity !== "" && Number(quantity) !== item.countedQty) save();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              save();
            }
          }}
          disabled={pending}
          placeholder="0"
          aria-label={`Quantity for ${item.name} in ${item.unit}`}
          className="w-20 rounded-xl border border-ink/15 bg-white px-2 py-1.5 text-right text-sm font-semibold text-ink outline-none focus:border-clay disabled:opacity-60"
        />
        <span className="w-12 text-[11px] text-ink-muted">{item.unit}</span>
        {error ? <span className="text-[11px] font-semibold text-red-600">{error}</span> : null}
      </div>
    );
  }

  return (
    <div className="mt-3 w-full space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {productMethod === COUNT_METHODS.WEIGHT ? (
          <label className="text-[11px] font-semibold text-ink-soft">
            This count
            <select
              value={method}
              onChange={(event) => chooseMethod(event.target.value as CountMethod | "MANUAL")}
              className="ml-2 rounded-full border border-ink/15 bg-white px-2 py-1 text-[11px] font-semibold"
            >
              <option value={COUNT_METHODS.WEIGHT}>Weigh</option>
              <option value={COUNT_METHODS.LIQUID}>Liquid level</option>
              <option value={COUNT_METHODS.BULK}>Bulk bag estimate</option>
              <option value={COUNT_METHODS.PACK}>Pack count</option>
              <option value="MANUAL">Enter quantity</option>
            </select>
          </label>
        ) : (
          <span className="rounded-full bg-cream px-2 py-1 font-semibold text-ink">
            {method === "MANUAL"
              ? "Entered manually"
              : method === COUNT_METHODS.WEIGHT
                ? "Weigh"
                : activeMethod === COUNT_METHODS.DIRECT
                  ? "Direct count"
                  : activeMethod === COUNT_METHODS.PACK
                    ? "Pack count"
                    : activeMethod === COUNT_METHODS.LIQUID
                      ? "Liquid level"
                      : "Bulk bag estimate"}
          </span>
        )}
        <span className="text-ink-muted">Stock unit {item.unit}</span>
        {preview.ok ? (
          <span
            className={cn(
              "font-semibold",
              preview.quality === "ESTIMATED" ? "text-amber-800" : "text-ink",
            )}
          >
            {formatQty(roundStockQty(preview.countedQty))} {item.unit}
            {preview.quality === "ESTIMATED" ? " · estimated" : " · counted"}
          </span>
        ) : null}
        {variance && Math.abs(variance.difference) > 0.005 ? (
          <span
            className={cn(
              "font-semibold",
              variance.significant ? "text-amber-800" : "text-ink-muted",
            )}
          >
            Variance {formatSigned(variance.difference)} {item.unit}
            {" · "}
            {formatMoney(variance.valueDifference)}
          </span>
        ) : null}
      </div>

      {method === COUNT_METHODS.WEIGHT ? (
        <WeightFields stockTakeId={stockTakeId} item={item} onChanged={onChanged} />
      ) : simple ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min="0"
            step="0.01"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            onBlur={() => {
              if (quantity !== "" && Number(quantity) !== item.countedQty) save();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                save();
              }
            }}
            placeholder="0"
            aria-label={`Quantity for ${item.name} in ${item.unit}`}
            className="w-24 rounded-xl border border-ink/15 bg-white px-3 py-2 text-right text-sm font-semibold text-ink outline-none focus:border-clay"
          />
          <span className="text-xs text-ink-muted">{item.unit}</span>
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl bg-cream/60 p-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-[11px] font-semibold text-ink-soft">
              {activeMethod === COUNT_METHODS.PACK
                ? "Full packs"
                : activeMethod === COUNT_METHODS.LIQUID
                  ? "Full containers"
                  : "Full bags"}
              <input
                type="number"
                min="0"
                step="1"
                value={fullCount}
                onChange={(event) => setFullCount(event.target.value)}
                className="mt-1 block w-24 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
              />
            </label>
            <label className="text-[11px] font-semibold text-ink-soft">
              {activeMethod === COUNT_METHODS.PACK
                ? "Units per pack"
                : activeMethod === COUNT_METHODS.LIQUID
                  ? "Container capacity"
                  : "Bag weight"}
              <input
                type="number"
                min="0"
                step="0.01"
                value={size}
                onChange={(event) => setSize(event.target.value)}
                className="mt-1 block w-28 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
              />
            </label>
            {activeMethod === COUNT_METHODS.PACK ? (
              <span className="pb-2 text-xs text-ink-muted">{item.unit}</span>
            ) : (
              <label className="text-[11px] font-semibold text-ink-soft">
                Unit
                <select
                  value={sizeUnit}
                  onChange={(event) => setSizeUnit(event.target.value)}
                  className="mt-1 block rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
                >
                  {(activeMethod === COUNT_METHODS.LIQUID
                    ? ["ml", "L"]
                    : ["g", "kg"]
                  ).map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {activeMethod === COUNT_METHODS.PACK ? (
              <label className="text-[11px] font-semibold text-ink-soft">
                Loose units
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={loose}
                  onChange={(event) => setLoose(event.target.value)}
                  className="mt-1 block w-24 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
                />
              </label>
            ) : null}
          </div>

          {sizeOverridden ? (
            <p className="text-[11px] text-ink-muted">
              This count uses a different size. The product default stays unchanged.
            </p>
          ) : null}

          {activeMethod !== COUNT_METHODS.PACK ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-ink-soft">
                  Opened {activeMethod === COUNT_METHODS.LIQUID ? "containers" : "bags"}
                </p>
                <button
                  type="button"
                  className="text-[11px] font-semibold text-clay"
                  onClick={() =>
                    setOpened((current) => [
                      ...current,
                      { percent: 50, capacity: null, capacityUnit: null },
                    ])
                  }
                >
                  Add opened
                </button>
              </div>
              {opened.length === 0 ? (
                <p className="text-[11px] text-ink-muted">None open.</p>
              ) : (
                opened.map((entry, index) => (
                  <div
                    key={`${index}-${entry.percent}`}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <Vessel percent={entry.percent} shape={shape} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <LevelPicker
                        value={entry.percent}
                        onChange={(percent) =>
                          setOpened((current) =>
                            current.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, percent } : row,
                            ),
                          )
                        }
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={size || "size"}
                          value={entry.capacity ?? ""}
                          aria-label={`Opened size ${index + 1}`}
                          onChange={(event) => {
                            const next = event.target.value;
                            setOpened((current) =>
                              current.map((row, rowIndex) =>
                                rowIndex === index
                                  ? {
                                      ...row,
                                      capacity: next === "" ? null : Number(next),
                                      capacityUnit: sizeUnit,
                                    }
                                  : row,
                              ),
                            );
                          }}
                          className="w-24 rounded-xl border border-ink/15 bg-white px-2 py-1 text-sm"
                        />
                        <span className="text-[11px] text-ink-muted">
                          {sizeUnit} · blank uses {size || "the default"} {sizeUnit}
                        </span>
                        <button
                          type="button"
                          className="text-[11px] font-semibold text-ink-muted"
                          onClick={() =>
                            setOpened((current) =>
                              current.filter((_, rowIndex) => rowIndex !== index),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
              <p className="text-[11px] text-amber-800">
                Fill levels are estimates, not a measured volume.
              </p>
            </div>
          ) : null}
        </div>
      )}

      {method === COUNT_METHODS.WEIGHT || preview.ok ? null : (
        <p className="text-[11px] font-semibold text-red-600">{preview.error}</p>
      )}
      {error ? <p className="text-[11px] font-semibold text-red-600">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        {simple || method === COUNT_METHODS.WEIGHT ? null : (
          <Button type="button" size="sm" onClick={save} disabled={pending || !preview.ok}>
            {pending ? "Saving…" : item.countedQty !== null ? "Update count" : "Save count"}
          </Button>
        )}
        {productMethod === COUNT_METHODS.WEIGHT || activeMethod === COUNT_METHODS.DIRECT ? null : (
          <button
            type="button"
            className="text-[11px] font-semibold text-ink-muted underline"
            onClick={() => chooseMethod(method === "MANUAL" ? productMethod : "MANUAL")}
          >
            {method === "MANUAL"
              ? `Use ${activeMethod === COUNT_METHODS.PACK ? "pack count" : activeMethod === COUNT_METHODS.LIQUID ? "liquid level" : "bag estimate"}`
              : "Enter quantity instead"}
          </button>
        )}
      </div>
    </div>
  );
}
