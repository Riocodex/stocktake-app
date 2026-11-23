"use client";

import { useMemo, useState, useTransition } from "react";

import { Button } from "@/components/ui";
import { saveMeasurementAction } from "@/lib/actions/stock";
import { formatMoney, formatQty } from "@/lib/format";
import {
  calculateStockMeasure,
  defaultWeighKind,
  roundMeasure,
  roundStockQty,
  type WeightContainerInput,
  type WeightSnapshot,
} from "@/lib/stock-measure";

type BottleRow = { weightG: string };
type ContainerRow = {
  mode: "GROSS" | "NET";
  gross: string;
  tare: string;
  net: string;
};

export type WeightItem = {
  id: string;
  name: string;
  unit: string;
  weighKind: string | null;
  defaultContainerCapacity: number | null;
  defaultContainerUnit: string | null;
  defaultBagWeight: number | null;
  defaultBagWeightUnit: string | null;
  emptyBottleWeightG: number | null;
  fullBottleWeightG: number | null;
  calibrationNotes: string | null;
  calibratedAt: string | null;
  defaultTareWeightG: number | null;
  unitPrice: number;
  countedQty: number | null;
  fullCount: number | null;
  measureSize: number | null;
  measureSizeUnit: string | null;
  weight: WeightSnapshot | null;
};

function whole(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMl(ml: number) {
  const rounded = roundMeasure(ml);
  if (rounded >= 1000) return `${roundMeasure(rounded / 1000)} L`;
  return `${rounded} ml`;
}

function formatLevel(percent: number) {
  const rounded = Math.round(percent * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function formatGrams(grams: number) {
  const rounded = roundMeasure(grams);
  if (rounded >= 1000) return `${roundMeasure(rounded / 1000)} kg`;
  return `${rounded} g`;
}

export function WeightFields({
  stockTakeId,
  item,
  onChanged,
}: {
  stockTakeId: string;
  item: WeightItem;
  onChanged: () => void;
}) {
  const initialKind =
    item.weight?.kind === "BULK" || item.weight?.kind === "LIQUID"
      ? item.weight.kind
      : defaultWeighKind(item.unit, item.weighKind);
  const [kind, setKind] = useState<"LIQUID" | "BULK">(initialKind);
  const bulk = kind === "BULK";
  const saved = item.weight?.kind === initialKind ? item.weight : null;
  const [fullCount, setFullCount] = useState(String(saved?.fullCount ?? item.fullCount ?? 0));
  const [size, setSize] = useState(
    saved
      ? String((bulk ? saved.bagWeight : saved.capacity) ?? "")
      : item.measureSize !== null
        ? String(item.measureSize)
        : String((bulk ? item.defaultBagWeight : item.defaultContainerCapacity) ?? ""),
  );
  const [sizeUnit, setSizeUnit] = useState(
    (bulk ? saved?.bagWeightUnit : saved?.capacityUnit) ||
      item.measureSizeUnit ||
      (bulk ? item.defaultBagWeightUnit : item.defaultContainerUnit) ||
      (bulk ? "kg" : "L"),
  );
  const [emptyG, setEmptyG] = useState(
    String(saved?.emptyWeightG ?? item.emptyBottleWeightG ?? ""),
  );
  const [fullG, setFullG] = useState(
    String(saved?.fullWeightG ?? item.fullBottleWeightG ?? ""),
  );
  const [bottles, setBottles] = useState<BottleRow[]>(
    saved?.bottles.map((bottle) => ({ weightG: String(bottle.weightG) })) ?? [],
  );
  const [containers, setContainers] = useState<ContainerRow[]>(
    saved?.containers.map((container) => ({
      mode: container.mode,
      gross: container.grossWeightG === null ? "" : String(container.grossWeightG),
      tare: container.tareWeightG === null ? "" : String(container.tareWeightG),
      net: container.mode === "NET" ? String(container.netWeightG) : "",
    })) ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const weightRequest = useMemo(() => {
    if (bulk) {
      return {
        kind: "BULK" as const,
        containers: containers.flatMap((row): WeightContainerInput[] => {
          if (row.mode === "NET") {
            if (row.net === "") return [];
            return [{ mode: "NET", netWeightG: Number(row.net) }];
          }
          if (row.gross === "") return [];
          return [
            {
              mode: "GROSS",
              grossWeightG: Number(row.gross),
              tareWeightG: row.tare === "" ? null : Number(row.tare),
            },
          ];
        }),
      };
    }
    return {
      kind: "LIQUID" as const,
      emptyWeightG: emptyG === "" ? null : Number(emptyG),
      fullWeightG: fullG === "" ? null : Number(fullG),
      bottles: bottles
        .filter((row) => row.weightG !== "")
        .map((row) => ({ weightG: Number(row.weightG) })),
    };
  }, [bulk, containers, emptyG, fullG, bottles]);

  function chooseKind(next: "LIQUID" | "BULK") {
    setKind(next);
    if (next === "BULK" && sizeUnit !== "g" && sizeUnit !== "kg") {
      setSizeUnit("kg");
      if (item.defaultBagWeight !== null) setSize(String(item.defaultBagWeight));
    }
    if (next === "LIQUID" && sizeUnit !== "ml" && sizeUnit !== "L") {
      setSizeUnit("L");
      if (item.defaultContainerCapacity !== null) setSize(String(item.defaultContainerCapacity));
    }
  }

  const preview = useMemo(() => {
    return calculateStockMeasure({
      method: "WEIGHT",
      stockUnit: item.unit,
      fullCount: whole(fullCount),
      size: size === "" ? null : Number(size),
      sizeUnit,
      weight: weightRequest,
    });
  }, [item.unit, fullCount, size, sizeUnit, weightRequest]);

  const bottleResults = preview.ok ? preview.weight?.bottles ?? [] : [];
  const containerResults = preview.ok ? preview.weight?.containers ?? [] : [];
  let bottleCursor = 0;
  let containerCursor = 0;

  const calibrationOverridden =
    !bulk &&
    ((item.emptyBottleWeightG !== null && Number(emptyG) !== item.emptyBottleWeightG) ||
      (item.fullBottleWeightG !== null && Number(fullG) !== item.fullBottleWeightG) ||
      (item.defaultContainerCapacity !== null &&
        size !== "" &&
        Math.abs(Number(size) - item.defaultContainerCapacity) > 0.0001));

  function save() {
    if (!preview.ok) return;
    setError(null);
    const formData = new FormData();
    formData.set("stockTakeId", stockTakeId);
    formData.set("itemId", item.id);
    formData.set("method", "WEIGHT");
    formData.set("fullCount", fullCount || "0");
    formData.set("size", size);
    formData.set("sizeUnit", sizeUnit);
    formData.set("weightJson", JSON.stringify(weightRequest));
    startTransition(async () => {
      const result = await saveMeasurementAction({ error: null }, formData);
      if (result.error) setError(result.error);
      else onChanged();
    });
  }

  return (
    <div className="space-y-3 rounded-2xl bg-cream/60 p-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => chooseKind("LIQUID")}
          className={`min-h-8 rounded-full px-3 py-1 text-[11px] font-semibold ${
            kind === "LIQUID" ? "bg-ink text-cream" : "bg-white text-ink"
          }`}
        >
          Bottles
        </button>
        <button
          type="button"
          onClick={() => chooseKind("BULK")}
          className={`min-h-8 rounded-full px-3 py-1 text-[11px] font-semibold ${
            kind === "BULK" ? "bg-ink text-cream" : "bg-white text-ink"
          }`}
        >
          Bulk ingredient
        </button>
      </div>
      <p className="text-[11px] font-semibold text-amber-800">
        Calculated from weight{bulk ? "" : ", not a measured volume"}.
      </p>
      {bulk ? (
        <p className="text-[11px] text-ink-muted">
          Gross is the container plus the ingredient. Net is a tared scale
          reading and is not reduced again.
        </p>
      ) : (
        <p className="text-[11px] text-ink-muted">
          Weigh each open bottle the same way it was calibrated, including the
          cap or pourer. A different pourer needs a new calibration.
        </p>
      )}
      {!bulk && item.calibrationNotes ? (
        <p className="text-[11px] text-ink-soft">{item.calibrationNotes}</p>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[11px] font-semibold text-ink-soft">
          {bulk ? "Full bags" : "Full unopened bottles"}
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
          {bulk ? "Bag weight" : "Bottle capacity"}
          <input
            type="number"
            min="0"
            step="0.01"
            value={size}
            onChange={(event) => setSize(event.target.value)}
            className="mt-1 block w-28 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
          />
        </label>
        <label className="text-[11px] font-semibold text-ink-soft">
          Unit
          <select
            value={sizeUnit}
            onChange={(event) => setSizeUnit(event.target.value)}
            className="mt-1 block rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
          >
            {(bulk ? ["g", "kg"] : ["ml", "L"]).map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </select>
        </label>
        {bulk ? null : (
          <>
            <label className="text-[11px] font-semibold text-ink-soft">
              Empty bottle (g)
              <input
                type="number"
                min="0"
                step="0.1"
                value={emptyG}
                onChange={(event) => setEmptyG(event.target.value)}
                className="mt-1 block w-28 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
              />
            </label>
            <label className="text-[11px] font-semibold text-ink-soft">
              Full bottle (g)
              <input
                type="number"
                min="0"
                step="0.1"
                value={fullG}
                onChange={(event) => setFullG(event.target.value)}
                className="mt-1 block w-28 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
              />
            </label>
          </>
        )}
      </div>
      {calibrationOverridden ? (
        <p className="text-[11px] text-ink-muted">
          This count uses different calibration. The product default stays unchanged.
        </p>
      ) : null}

      {bulk ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-ink-soft">Opened containers</p>
            <button
              type="button"
              className="text-[11px] font-semibold text-clay"
              onClick={() =>
                setContainers((current) => [
                  ...current,
                  {
                    mode: "GROSS",
                    gross: "",
                    tare: item.defaultTareWeightG !== null ? String(item.defaultTareWeightG) : "",
                    net: "",
                  },
                ])
              }
            >
              Add container
            </button>
          </div>
          {containers.length === 0 ? (
            <p className="text-[11px] text-ink-muted">No opened container weighed.</p>
          ) : (
            containers.map((row, index) => {
              const included = row.mode === "NET" ? row.net !== "" : row.gross !== "";
              const result = included ? containerResults[containerCursor] : null;
              if (included) containerCursor += 1;
              return (
                <div key={index} className="space-y-2 rounded-xl bg-white/70 p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {(["GROSS", "NET"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          setContainers((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, mode } : entry,
                            ),
                          )
                        }
                        className={`min-h-8 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          row.mode === mode ? "bg-ink text-cream" : "bg-cream text-ink"
                        }`}
                      >
                        {mode === "GROSS" ? "Gross" : "Net"}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="text-[11px] font-semibold text-ink-muted"
                      onClick={() =>
                        setContainers((current) =>
                          current.filter((_, entryIndex) => entryIndex !== index),
                        )
                      }
                    >
                      Remove
                    </button>
                    {result ? (
                      <span className="text-[11px] font-semibold text-ink">
                        Net {formatGrams(result.netWeightG)}
                      </span>
                    ) : null}
                  </div>
                  {row.mode === "GROSS" ? (
                    <div className="flex flex-wrap gap-2">
                      <label className="text-[11px] font-semibold text-ink-soft">
                        Container + ingredient (g)
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={row.gross}
                          onChange={(event) => {
                            const next = event.target.value;
                            setContainers((current) =>
                              current.map((entry, entryIndex) =>
                                entryIndex === index ? { ...entry, gross: next } : entry,
                              ),
                            );
                          }}
                          className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </label>
                      <label className="text-[11px] font-semibold text-ink-soft">
                        Empty container (g)
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={row.tare}
                          onChange={(event) => {
                            const next = event.target.value;
                            setContainers((current) =>
                              current.map((entry, entryIndex) =>
                                entryIndex === index ? { ...entry, tare: next } : entry,
                              ),
                            );
                          }}
                          className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </label>
                    </div>
                  ) : (
                    <label className="text-[11px] font-semibold text-ink-soft">
                      Ingredient only (g)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={row.net}
                        onChange={(event) => {
                          const next = event.target.value;
                          setContainers((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, net: next } : entry,
                            ),
                          );
                        }}
                        className="mt-1 block w-36 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
                      />
                      <span className="mt-1 block font-normal text-ink-muted">
                        Already tared. The empty container is not subtracted again.
                      </span>
                    </label>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-ink-soft">Opened bottles</p>
            <button
              type="button"
              className="text-[11px] font-semibold text-clay"
              onClick={() => setBottles((current) => [...current, { weightG: "" }])}
            >
              Add opened bottle
            </button>
          </div>
          {bottles.length === 0 ? (
            <p className="text-[11px] text-ink-muted">No opened bottle weighed.</p>
          ) : (
            bottles.map((row, index) => {
              const result = row.weightG === "" ? null : bottleResults[bottleCursor];
              if (row.weightG !== "") bottleCursor += 1;
              return (
                <div key={index} className="flex flex-wrap items-center gap-2">
                  <label className="text-[11px] font-semibold text-ink-soft">
                    Bottle {index + 1} (g)
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={row.weightG}
                      aria-label={`Opened bottle ${index + 1} weight in grams`}
                      onChange={(event) => {
                        const next = event.target.value;
                        setBottles((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { weightG: next } : entry,
                          ),
                        );
                      }}
                      className="mt-1 block w-28 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm font-semibold"
                    />
                  </label>
                  {result ? (
                    <span className="text-[11px] font-semibold text-ink">
                      {formatMl(result.remainingMl)} left · {formatLevel(result.percent)}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-ink-muted"
                    onClick={() =>
                      setBottles((current) =>
                        current.filter((_, entryIndex) => entryIndex !== index),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {preview.ok ? (
        <p className="text-sm font-semibold text-ink">
          Total {formatQty(roundStockQty(preview.countedQty))} {item.unit}
          {" · "}
          {formatMoney(roundStockQty(roundStockQty(preview.countedQty) * item.unitPrice))}
          <span className="ml-1 text-[11px] font-semibold text-amber-800">
            Calculated from weight
          </span>
        </p>
      ) : (
        <p className="text-[11px] font-semibold text-red-600">{preview.error}</p>
      )}
      {error ? <p className="text-[11px] font-semibold text-red-600">{error}</p> : null}
      <Button type="button" size="sm" onClick={save} disabled={pending || !preview.ok}>
        {pending ? "Saving…" : item.countedQty !== null ? "Update count" : "Save count"}
      </Button>
    </div>
  );
}
