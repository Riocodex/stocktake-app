import { VARIANCE_ALERT_RATIO } from "./constants";
import {
  canonicalUnit,
  convertQuantity,
  isMassUnit,
  isVolumeUnit,
} from "./units";

/**
 * Smart stock-take measurement.
 *
 * The number that stock uses is always `countedQty` in the item's stock unit.
 * These helpers only explain how that number was reached. They do not write
 * stock.
 */

export const COUNT_METHODS = {
  DIRECT: "DIRECT",
  PACK: "PACK",
  LIQUID: "LIQUID",
  BULK: "BULK",
  WEIGHT: "WEIGHT",
} as const;

export type CountMethod = (typeof COUNT_METHODS)[keyof typeof COUNT_METHODS];

export const MEASURE_QUALITIES = {
  COUNTED: "COUNTED",
  ESTIMATED: "ESTIMATED",
  MANUAL: "MANUAL",
  WEIGHED: "WEIGHED",
} as const;

export type MeasureQuality =
  (typeof MEASURE_QUALITIES)[keyof typeof MEASURE_QUALITIES];

/** Selectable fill levels. Anything else is rejected. */
export const LEVEL_PERCENTS = [
  0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100,
] as const;

export type LevelPercent = (typeof LEVEL_PERCENTS)[number];

export const COUNT_METHOD_LABELS: Record<CountMethod, string> = {
  DIRECT: "Direct count",
  PACK: "Pack count",
  LIQUID: "Liquid level",
  BULK: "Bulk bag estimate",
  WEIGHT: "Weigh",
};

export const QUALITY_LABELS: Record<MeasureQuality, string> = {
  COUNTED: "Counted",
  ESTIMATED: "Estimated",
  MANUAL: "Entered manually",
  WEIGHED: "Calculated from weight",
};

export const WEIGHT_KINDS = {
  LIQUID: "LIQUID",
  BULK: "BULK",
} as const;

export type WeightKind = (typeof WEIGHT_KINDS)[keyof typeof WEIGHT_KINDS];

export type WeightReadingMode = "GROSS" | "NET";

export type WeightBottleInput = { weightG: number };

export type WeightContainerInput = {
  mode: WeightReadingMode;
  grossWeightG?: number | null;
  tareWeightG?: number | null;
  netWeightG?: number | null;
};

/** Inputs for one scale count. Calculated totals in here are ignored. */
export type WeightRequest = {
  kind: WeightKind;
  emptyWeightG?: number | null;
  fullWeightG?: number | null;
  bottles?: WeightBottleInput[] | null;
  containers?: WeightContainerInput[] | null;
};

export type WeightBottleDetail = {
  weightG: number;
  remainingMl: number;
  percent: number;
};

export type WeightContainerDetail = {
  mode: WeightReadingMode;
  grossWeightG: number | null;
  tareWeightG: number | null;
  netWeightG: number;
};

/**
 * Calibration and raw readings stored on the line.
 * Later product changes do not alter this snapshot.
 */
export type WeightSnapshot = {
  kind: WeightKind;
  emptyWeightG: number | null;
  fullWeightG: number | null;
  capacity: number | null;
  capacityUnit: string | null;
  fullCount: number;
  bottles: WeightBottleDetail[];
  bagWeight: number | null;
  bagWeightUnit: string | null;
  containers: WeightContainerDetail[];
};

export type OpenedEntry = {
  percent: number;
  capacity?: number | null;
  capacityUnit?: string | null;
};

export type CountRequest = {
  method: CountMethod | "MANUAL";
  quantity?: number | null;
  fullCount?: number | null;
  size?: number | null;
  sizeUnit?: string | null;
  looseQty?: number | null;
  opened?: OpenedEntry[] | null;
  weight?: WeightRequest | null;
};

export type MeasureSuccess = {
  ok: true;
  countedQty: number;
  quality: MeasureQuality;
  method: CountMethod;
  fullCount: number | null;
  size: number | null;
  sizeUnit: string | null;
  looseQty: number | null;
  opened: OpenedEntry[];
  weight: WeightSnapshot | null;
};

export type MeasureFailure = { ok: false; error: string };

export type MeasureResult = MeasureSuccess | MeasureFailure;

const LEVEL_SET = new Set<number>(LEVEL_PERCENTS);

/** Product setting "WEIGH" and a saved line method "WEIGHT" are the same count. */
export function preferredCountMethod(value: string | null | undefined): CountMethod {
  if (value === "WEIGH" || value === COUNT_METHODS.WEIGHT) return COUNT_METHODS.WEIGHT;
  if (value && isCountMethod(value)) return value;
  return COUNT_METHODS.DIRECT;
}

/** Bottle weighing unless the product, or a mass stock unit, says otherwise. */
export function defaultWeighKind(
  unit: string,
  weighKind?: string | null,
): "LIQUID" | "BULK" {
  if (weighKind === "BULK" || weighKind === "LIQUID") return weighKind;
  return isMassUnit(canonicalUnit(unit)) ? "BULK" : "LIQUID";
}

export function isCountMethod(value: string): value is CountMethod {
  return (
    value === COUNT_METHODS.DIRECT ||
    value === COUNT_METHODS.PACK ||
    value === COUNT_METHODS.LIQUID ||
    value === COUNT_METHODS.BULK ||
    value === COUNT_METHODS.WEIGHT
  );
}

export function isLevelPercent(value: number): value is LevelPercent {
  return LEVEL_SET.has(value);
}

/** Six decimal places, enough to kill binary float noise before stock rounding. */
export function roundMeasure(value: number) {
  return Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
}

/** Matches the existing stock ledger, which stores quantities to 2 decimals. */
export function roundStockQty(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function fail(error: string): MeasureFailure {
  return { ok: false, error };
}

function readNonNegative(value: number | null | undefined, label: string) {
  if (value === null || value === undefined) {
    return { ok: false as const, error: `${label} is required.` };
  }
  if (!Number.isFinite(value)) {
    return { ok: false as const, error: `${label} must be a finite number.` };
  }
  if (value < 0) {
    return { ok: false as const, error: `${label} cannot be negative.` };
  }
  return { ok: true as const, value };
}

function readPositive(value: number | null | undefined, label: string) {
  const read = readNonNegative(value, label);
  if (!read.ok) return read;
  if (read.value <= 0) {
    return { ok: false as const, error: `${label} must be greater than zero.` };
  }
  return read;
}

function readWhole(value: number | null | undefined, label: string) {
  const read = readNonNegative(value, label);
  if (!read.ok) return read;
  if (!Number.isInteger(read.value)) {
    return { ok: false as const, error: `${label} must be a whole number.` };
  }
  return read;
}

function normaliseOpened(
  opened: OpenedEntry[] | null | undefined,
  family: "volume" | "mass",
  fallbackSize: number,
  fallbackUnit: string,
): { ok: true; entries: OpenedEntry[] } | MeasureFailure {
  if (!opened || opened.length === 0) {
    return { ok: true, entries: [] };
  }
  if (opened.length > 40) {
    return fail("Too many opened containers. Count them in smaller groups.");
  }

  const entries: OpenedEntry[] = [];
  for (const entry of opened) {
    const percent = Number(entry?.percent);
    if (!Number.isFinite(percent) || !isLevelPercent(percent)) {
      return fail(
        "Opened level must be one of 0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 or 100%.",
      );
    }
    const hasOwn =
      entry.capacity !== null && entry.capacity !== undefined;
    let capacity = fallbackSize;
    let capacityUnit = fallbackUnit;
    if (hasOwn) {
      const size = readPositive(Number(entry.capacity), "Opened container size");
      if (!size.ok) return size;
      const unit = canonicalUnit(entry.capacityUnit || fallbackUnit);
      if (!unit) return fail("Opened container unit is required.");
      if (family === "volume" && !isVolumeUnit(unit)) {
        return fail("Opened liquid containers must use ml or L.");
      }
      if (family === "mass" && !isMassUnit(unit)) {
        return fail("Opened bags must use g or kg.");
      }
      capacity = size.value;
      capacityUnit = unit;
    }
    entries.push({ percent, capacity, capacityUnit });
  }
  return { ok: true, entries };
}

function amountInBase(quantity: number, unit: string, family: "volume" | "mass") {
  const base = family === "volume" ? "ml" : "g";
  return convertQuantity(quantity, unit, base);
}

/**
 * Turn a count into the item's stock unit.
 *
 * Volume and mass convert through the existing unit helpers.
 * A discrete stock unit (bottle, can, bag, unit) is "one container", so the
 * result is full containers plus the opened fraction — and only when every
 * opened container is the same size. Mixed sizes need a volume or mass stock unit.
 */
function toStockUnit(options: {
  totalBase: number;
  baseUnit: string;
  stockUnit: string;
  containerBase: number;
  discrete: boolean;
  mixedSizes: boolean;
  familyLabel: string;
}): MeasureResult | { ok: true; quantity: number } {
  const stock = canonicalUnit(options.stockUnit);
  if (!stock) return fail("This product has no stock unit.");

  const sameFamily =
    (options.baseUnit === "ml" && isVolumeUnit(stock)) ||
    (options.baseUnit === "g" && isMassUnit(stock));

  if (sameFamily) {
    const converted = convertQuantity(
      options.totalBase,
      options.baseUnit,
      stock,
    );
    if (!converted.ok) return converted;
    return { ok: true, quantity: converted.quantity };
  }

  if (!options.discrete) {
    return fail(
      `Cannot convert ${options.familyLabel} into ${stock}. Leave the stock unit as ${options.familyLabel} or count in ${stock}.`,
    );
  }

  if (options.mixedSizes) {
    return fail(
      `Opened containers have different sizes. Stock is kept in ${stock}, so use one size or change the stock unit to ${options.familyLabel}.`,
    );
  }

  if (!(options.containerBase > 0)) {
    return fail("Container size must be greater than zero.");
  }

  return {
    ok: true,
    quantity: roundMeasure(options.totalBase / options.containerBase),
  };
}

export function calculateStockMeasure(
  request: CountRequest & { stockUnit: string },
): MeasureResult {
  const stockUnit = canonicalUnit(request.stockUnit);
  if (!stockUnit) return fail("This product has no stock unit.");

  if (request.method === "MANUAL" || request.method === COUNT_METHODS.DIRECT) {
    const quantity = readNonNegative(
      request.quantity === null || request.quantity === undefined
        ? null
        : Number(request.quantity),
      "Quantity",
    );
    if (!quantity.ok) return quantity;
    const manual = request.method === "MANUAL";
    return {
      ok: true,
      countedQty: roundMeasure(quantity.value),
      quality: manual ? MEASURE_QUALITIES.MANUAL : MEASURE_QUALITIES.COUNTED,
      method: COUNT_METHODS.DIRECT,
      fullCount: null,
      size: null,
      sizeUnit: null,
      looseQty: null,
      opened: [],
      weight: null,
    };
  }

  if (request.method === COUNT_METHODS.WEIGHT) {
    return calculateWeight(request, stockUnit);
  }

  if (!isCountMethod(request.method)) {
    return fail("Choose a counting method.");
  }

  if (request.method === COUNT_METHODS.PACK) {
    const full = readWhole(request.fullCount ?? 0, "Full packs");
    if (!full.ok) return full;
    const perPack = readPositive(request.size ?? null, "Units per pack");
    if (!perPack.ok) return perPack;
    const loose = readNonNegative(request.looseQty ?? 0, "Loose units");
    if (!loose.ok) return loose;
    const sizeUnit = canonicalUnit(request.sizeUnit || stockUnit);
    if (!sizeUnit) return fail("Pack contents need a unit.");

    const contents = roundMeasure(full.value * perPack.value + loose.value);
    const converted = convertQuantity(contents, sizeUnit, stockUnit, {
      unitsPerStockUnit: perPack.value,
    });
    if (!converted.ok) return converted;

    return {
      ok: true,
      countedQty: converted.quantity,
      quality: MEASURE_QUALITIES.COUNTED,
      method: COUNT_METHODS.PACK,
      fullCount: full.value,
      size: perPack.value,
      sizeUnit,
      looseQty: loose.value,
      opened: [],
      weight: null,
    };
  }

  const family = request.method === COUNT_METHODS.LIQUID ? "volume" : "mass";
  const familyLabel = family === "volume" ? "litres or ml" : "kg or g";
  const baseUnit = family === "volume" ? "ml" : "g";

  const full = readWhole(
    request.fullCount ?? 0,
    family === "volume" ? "Full containers" : "Full bags",
  );
  if (!full.ok) return full;
  const size = readPositive(
    request.size ?? null,
    family === "volume" ? "Container capacity" : "Bag weight",
  );
  if (!size.ok) return size;
  const sizeUnit = canonicalUnit(request.sizeUnit || "");
  if (!sizeUnit) {
    return fail(
      family === "volume"
        ? "Container capacity must be in ml or L."
        : "Bag weight must be in g or kg.",
    );
  }
  if (family === "volume" && !isVolumeUnit(sizeUnit)) {
    return fail("Container capacity must be in ml or L.");
  }
  if (family === "mass" && !isMassUnit(sizeUnit)) {
    return fail("Bag weight must be in g or kg.");
  }

  const opened = normaliseOpened(
    request.opened,
    family,
    size.value,
    sizeUnit,
  );
  if (!opened.ok) return opened;

  const defaultBase = amountInBase(size.value, sizeUnit, family);
  if (!defaultBase.ok) return defaultBase;

  let totalBase = full.value * defaultBase.quantity;
  let mixed = false;
  for (const entry of opened.entries) {
    const entryBase = amountInBase(
      entry.capacity ?? size.value,
      entry.capacityUnit || sizeUnit,
      family,
    );
    if (!entryBase.ok) return entryBase;
    if (Math.abs(entryBase.quantity - defaultBase.quantity) > 0.000001) {
      mixed = true;
    }
    totalBase += (entry.percent / 100) * entryBase.quantity;
  }
  totalBase = roundMeasure(totalBase);

  const stockQty = toStockUnit({
    totalBase,
    baseUnit,
    stockUnit,
    containerBase: defaultBase.quantity,
    discrete: !isVolumeUnit(stockUnit) && !isMassUnit(stockUnit),
    mixedSizes: mixed,
    familyLabel,
  });
  if (!("quantity" in stockQty)) return stockQty;

  return {
    ok: true,
    countedQty: stockQty.quantity,
    quality: MEASURE_QUALITIES.ESTIMATED,
    method: request.method,
    fullCount: full.value,
    size: size.value,
    sizeUnit,
    looseQty: null,
    opened: opened.entries,
    weight: null,
  };
}

const MAX_WEIGHED = 40;

function weightSnapshotBase(
  kind: WeightKind,
  fullCount: number,
): WeightSnapshot {
  return {
    kind,
    emptyWeightG: null,
    fullWeightG: null,
    capacity: null,
    capacityUnit: null,
    fullCount,
    bottles: [],
    bagWeight: null,
    bagWeightUnit: null,
    containers: [],
  };
}

/**
 * Remaining volume from calibrated empty and full weights.
 * The span between those weights stands in for density, so a heavier
 * liquid is not assumed to be water.
 */
function bottleRemainingMl(
  weightG: number,
  emptyG: number,
  fullG: number,
  capacityMl: number,
): { ok: true; remainingMl: number; percent: number } | MeasureFailure {
  const reading = readNonNegative(weightG, "Opened bottle weight");
  if (!reading.ok) return reading;
  if (reading.value < emptyG - 0.000001) {
    return fail(
      "Opened bottle weight cannot be less than the empty bottle weight. Check the cap, pourer, and scale.",
    );
  }
  if (reading.value > fullG + 0.000001) {
    return fail(
      "Opened bottle weight is above the calibrated full weight. Correct the reading or recalibrate with the same cap and pourer. The extra weight is not removed automatically.",
    );
  }
  const fraction = (reading.value - emptyG) / (fullG - emptyG);
  return {
    ok: true,
    remainingMl: roundMeasure(fraction * capacityMl),
    percent: roundMeasure(fraction * 100),
  };
}

function calculateWeight(
  request: CountRequest & { stockUnit: string },
  stockUnit: string,
): MeasureResult {
  const weight = request.weight;
  if (!weight || (weight.kind !== "LIQUID" && weight.kind !== "BULK")) {
    return fail("Choose bottle weighing or bulk weighing.");
  }

  const full = readWhole(
    request.fullCount ?? 0,
    weight.kind === "LIQUID" ? "Full bottles" : "Full bags",
  );
  if (!full.ok) return full;

  if (weight.kind === "LIQUID") {
    if (
      weight.emptyWeightG === null ||
      weight.emptyWeightG === undefined ||
      weight.fullWeightG === null ||
      weight.fullWeightG === undefined
    ) {
      return fail(
        "Bottle calibration is incomplete. Enter the empty and full bottle weights, or count another way.",
      );
    }
    const empty = readNonNegative(Number(weight.emptyWeightG), "Empty bottle weight");
    if (!empty.ok) return empty;
    const fullWeight = readNonNegative(Number(weight.fullWeightG), "Full bottle weight");
    if (!fullWeight.ok) return fullWeight;
    if (fullWeight.value <= empty.value) {
      return fail("Full bottle weight must be greater than the empty bottle weight.");
    }

    const size = readPositive(request.size ?? null, "Container capacity");
    if (!size.ok) return size;
    const sizeUnit = canonicalUnit(request.sizeUnit || "");
    if (!sizeUnit || !isVolumeUnit(sizeUnit)) {
      return fail("Container capacity must be in ml or L.");
    }
    const capacityBase = amountInBase(size.value, sizeUnit, "volume");
    if (!capacityBase.ok) return capacityBase;

    const bottles = weight.bottles ?? [];
    if (bottles.length > MAX_WEIGHED) {
      return fail("Too many opened bottles. Weigh them in smaller groups.");
    }
    const details: WeightBottleDetail[] = [];
    let openedMl = 0;
    for (const bottle of bottles) {
      if (bottle?.weightG === null || bottle?.weightG === undefined) {
        return fail("Opened bottle weight is required.");
      }
      const remaining = bottleRemainingMl(
        Number(bottle.weightG),
        empty.value,
        fullWeight.value,
        capacityBase.quantity,
      );
      if (!remaining.ok) return remaining;
      openedMl += remaining.remainingMl;
      details.push({
        weightG: Number(bottle.weightG),
        remainingMl: remaining.remainingMl,
        percent: remaining.percent,
      });
    }

    const totalMl = roundMeasure(full.value * capacityBase.quantity + openedMl);
    const stockQty = toStockUnit({
      totalBase: totalMl,
      baseUnit: "ml",
      stockUnit,
      containerBase: capacityBase.quantity,
      discrete: !isVolumeUnit(stockUnit) && !isMassUnit(stockUnit),
      mixedSizes: false,
      familyLabel: "litres or ml",
    });
    if (!("quantity" in stockQty)) return stockQty;

    return {
      ok: true,
      countedQty: stockQty.quantity,
      quality: MEASURE_QUALITIES.WEIGHED,
      method: COUNT_METHODS.WEIGHT,
      fullCount: full.value,
      size: size.value,
      sizeUnit,
      looseQty: null,
      opened: [],
      weight: {
        ...weightSnapshotBase("LIQUID", full.value),
        emptyWeightG: empty.value,
        fullWeightG: fullWeight.value,
        capacity: size.value,
        capacityUnit: sizeUnit,
        bottles: details,
      },
    };
  }

  const containers = weight.containers ?? [];
  if (containers.length > MAX_WEIGHED) {
    return fail("Too many containers. Weigh them in smaller groups.");
  }

  let bagWeight: number | null = null;
  let bagUnit: string | null = null;
  let bagGrams = 0;
  const hasBagSize = request.size !== null && request.size !== undefined;
  if (hasBagSize || full.value > 0) {
    const size = readPositive(request.size ?? null, "Bag weight");
    if (!size.ok) return size;
    const sizeUnit = canonicalUnit(request.sizeUnit || "");
    if (!sizeUnit || !isMassUnit(sizeUnit)) {
      return fail("Bag weight must be in g or kg.");
    }
    const bagBase = amountInBase(size.value, sizeUnit, "mass");
    if (!bagBase.ok) return bagBase;
    bagWeight = size.value;
    bagUnit = sizeUnit;
    bagGrams = bagBase.quantity;
  }

  const details: WeightContainerDetail[] = [];
  let netGrams = 0;
  for (const container of containers) {
    const mode = container?.mode;
    if (mode !== "GROSS" && mode !== "NET") {
      return fail("Each container must be a gross or net reading.");
    }
    if (mode === "NET") {
      const net = readNonNegative(
        container.netWeightG === null || container.netWeightG === undefined
          ? null
          : Number(container.netWeightG),
        "Net ingredient weight",
      );
      if (!net.ok) return net;
      netGrams += net.value;
      details.push({
        mode: "NET",
        grossWeightG: null,
        tareWeightG: null,
        netWeightG: net.value,
      });
      continue;
    }

    if (container.grossWeightG === null || container.grossWeightG === undefined) {
      return fail("Enter the gross weight of the container and its contents.");
    }
    if (container.tareWeightG === null || container.tareWeightG === undefined) {
      return fail("Enter the empty container weight. A gross reading includes the container.");
    }
    const gross = readNonNegative(Number(container.grossWeightG), "Gross weight");
    if (!gross.ok) return gross;
    const tare = readNonNegative(Number(container.tareWeightG), "Empty container weight");
    if (!tare.ok) return tare;
    if (tare.value > gross.value + 0.000001) {
      return fail("Empty container weight cannot be greater than the gross weight.");
    }
    const net = roundMeasure(gross.value - tare.value);
    netGrams += net;
    details.push({
      mode: "GROSS",
      grossWeightG: gross.value,
      tareWeightG: tare.value,
      netWeightG: net,
    });
  }

  const totalGrams = roundMeasure(full.value * bagGrams + netGrams);
  const discrete = !isMassUnit(stockUnit) && !isVolumeUnit(stockUnit);
  if (discrete && !(bagGrams > 0)) {
    return fail(
      `Stock is kept in ${stockUnit}. Enter a bag weight, or count in kg or g.`,
    );
  }
  const stockQty = toStockUnit({
    totalBase: totalGrams,
    baseUnit: "g",
    stockUnit,
    containerBase: bagGrams > 0 ? bagGrams : totalGrams || 1,
    discrete,
    mixedSizes: false,
    familyLabel: "kg or g",
  });
  if (!("quantity" in stockQty)) return stockQty;

  return {
    ok: true,
    countedQty: stockQty.quantity,
    quality: MEASURE_QUALITIES.WEIGHED,
    method: COUNT_METHODS.WEIGHT,
    fullCount: full.value,
    size: bagWeight,
    sizeUnit: bagUnit,
    looseQty: null,
    opened: [],
    weight: {
      ...weightSnapshotBase("BULK", full.value),
      bagWeight,
      bagWeightUnit: bagUnit,
      containers: details,
    },
  };
}

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseWeightJson(raw: string | null | undefined): WeightSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WeightSnapshot> | null;
    if (!parsed || (parsed.kind !== "LIQUID" && parsed.kind !== "BULK")) return null;
    const bottles = Array.isArray(parsed.bottles)
      ? parsed.bottles.flatMap((bottle) => {
          const weightG = finiteOrNull(bottle?.weightG);
          const remainingMl = finiteOrNull(bottle?.remainingMl);
          const percent = finiteOrNull(bottle?.percent);
          if (weightG === null || remainingMl === null || percent === null) return [];
          return [{ weightG, remainingMl, percent }];
        })
      : [];
    const containers = Array.isArray(parsed.containers)
      ? parsed.containers.flatMap((container) => {
          if (container?.mode !== "GROSS" && container?.mode !== "NET") return [];
          const netWeightG = finiteOrNull(container.netWeightG);
          if (netWeightG === null) return [];
          return [
            {
              mode: container.mode,
              grossWeightG: finiteOrNull(container.grossWeightG),
              tareWeightG: finiteOrNull(container.tareWeightG),
              netWeightG,
            },
          ];
        })
      : [];
    return {
      kind: parsed.kind,
      emptyWeightG: finiteOrNull(parsed.emptyWeightG),
      fullWeightG: finiteOrNull(parsed.fullWeightG),
      capacity: finiteOrNull(parsed.capacity),
      capacityUnit: parsed.capacityUnit ? String(parsed.capacityUnit) : null,
      fullCount: finiteOrNull(parsed.fullCount) ?? 0,
      bottles,
      bagWeight: finiteOrNull(parsed.bagWeight),
      bagWeightUnit: parsed.bagWeightUnit ? String(parsed.bagWeightUnit) : null,
      containers,
    };
  } catch {
    return null;
  }
}

export function parseOpenedJson(raw: string | null | undefined): OpenedEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const row = entry as OpenedEntry;
      const percent = Number(row.percent);
      if (!Number.isFinite(percent)) return [];
      return [
        {
          percent,
          capacity:
            row.capacity === null || row.capacity === undefined
              ? null
              : Number(row.capacity),
          capacityUnit: row.capacityUnit ?? null,
        },
      ];
    });
  } catch {
    return [];
  }
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * Shared parser for the web form and the mobile count request.
 * The calculated total is never read from the client.
 */
export function parseCountRequest(raw: unknown): {
  ok: true;
  request: CountRequest;
} | MeasureFailure {
  if (!raw || typeof raw !== "object") {
    return fail("Counting details are missing.");
  }
  const body = raw as Record<string, unknown>;
  const methodRaw = String(body.method ?? "").trim().toUpperCase();
  if (methodRaw !== "MANUAL" && !isCountMethod(methodRaw)) {
    return fail("Choose a counting method.");
  }

  const quantity = num(body.quantity);
  const fullCount = num(body.fullCount);
  const size = num(body.size);
  const looseQty = num(body.looseQty);
  if (
    Number.isNaN(quantity) ||
    Number.isNaN(fullCount) ||
    Number.isNaN(size) ||
    Number.isNaN(looseQty)
  ) {
    return fail("Quantities must be finite numbers.");
  }

  let opened: OpenedEntry[] | null = null;
  if (Array.isArray(body.opened)) {
    opened = body.opened as OpenedEntry[];
  } else if (typeof body.openedJson === "string" && body.openedJson.trim()) {
    opened = parseOpenedJson(body.openedJson);
  }

  const weight = parseWeightInput(body);
  if (!weight.ok) return weight;

  return {
    ok: true,
    request: {
      method: methodRaw as CountRequest["method"],
      quantity,
      fullCount,
      size,
      sizeUnit: body.sizeUnit ? String(body.sizeUnit) : null,
      looseQty,
      opened,
      weight: weight.weight,
    },
  };
}

function parseWeightInput(body: Record<string, unknown>): {
  ok: true;
  weight: WeightRequest | null;
} | MeasureFailure {
  let raw = body.weight;
  if (typeof body.weightJson === "string" && body.weightJson.trim()) {
    try {
      raw = JSON.parse(body.weightJson) as unknown;
    } catch {
      return fail("Weight readings could not be read.");
    }
  }
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, weight: null };
  }
  if (typeof raw !== "object") return fail("Weight readings could not be read.");
  const source = raw as Record<string, unknown>;
  const kind = String(source.kind ?? "").trim().toUpperCase();
  if (kind !== "LIQUID" && kind !== "BULK") {
    return fail("Choose bottle weighing or bulk weighing.");
  }
  const emptyWeightG = num(source.emptyWeightG);
  const fullWeightG = num(source.fullWeightG);
  if (Number.isNaN(emptyWeightG) || Number.isNaN(fullWeightG)) {
    return fail("Weights must be finite numbers.");
  }

  const bottles: WeightBottleInput[] = [];
  if (Array.isArray(source.bottles)) {
    for (const row of source.bottles) {
      if (!row || typeof row !== "object") {
        return fail("Opened bottle weight is required.");
      }
      const weightG = num((row as { weightG?: unknown }).weightG);
      if (weightG === null || Number.isNaN(weightG)) {
        return fail("Opened bottle weight is required.");
      }
      bottles.push({ weightG });
    }
  }

  const containers: WeightContainerInput[] = [];
  if (Array.isArray(source.containers)) {
    for (const row of source.containers) {
      if (!row || typeof row !== "object") {
        return fail("Each container must be a gross or net reading.");
      }
      const record = row as Record<string, unknown>;
      const mode = String(record.mode ?? "").trim().toUpperCase();
      if (mode !== "GROSS" && mode !== "NET") {
        return fail("Each container must be a gross or net reading.");
      }
      const grossWeightG = num(record.grossWeightG);
      const tareWeightG = num(record.tareWeightG);
      const netWeightG = num(record.netWeightG);
      if (
        Number.isNaN(grossWeightG) ||
        Number.isNaN(tareWeightG) ||
        Number.isNaN(netWeightG)
      ) {
        return fail("Weights must be finite numbers.");
      }
      containers.push({
        mode,
        grossWeightG,
        tareWeightG,
        netWeightG,
      });
    }
  }

  return {
    ok: true,
    weight: { kind, emptyWeightG, fullWeightG, bottles, containers },
  };
}

export type VarianceReview = {
  difference: number;
  valueDifference: number;
  significant: boolean;
};

/** Difference from the quantity on record. Not a loss classification. */
export function reviewVariance(
  expected: number,
  counted: number,
  unitPrice: number,
): VarianceReview {
  const difference = roundStockQty(counted - expected);
  const valueDifference = roundStockQty(difference * (Number.isFinite(unitPrice) ? unitPrice : 0));
  const ratio =
    expected > 0 ? Math.abs(difference) / expected : difference === 0 ? 0 : 1;
  const significant =
    Math.abs(difference) > 0.005 &&
    (expected <= 0 || ratio > VARIANCE_ALERT_RATIO);
  return { difference, valueDifference, significant };
}

/**
 * Recompute a saved line and reject it when the stored quantity was not
 * produced by these rules. Historical lines (no method) and direct or manual
 * entries keep the quantity the user saved.
 */
export function assertStoredLine(
  line: {
    countedQty: number;
    countMethod?: string | null;
    measureQuality?: string | null;
    fullCount?: number | null;
    measureSize?: number | null;
    measureSizeUnit?: string | null;
    looseQty?: number | null;
    openedJson?: string | null;
    weightJson?: string | null;
  },
  stockUnit: string,
) {
  if (!Number.isFinite(line.countedQty) || line.countedQty < 0) {
    throw new Error("Counted quantity must be zero or more.");
  }
  if (
    !line.countMethod ||
    line.measureQuality === MEASURE_QUALITIES.MANUAL ||
    line.countMethod === COUNT_METHODS.DIRECT
  ) {
    return;
  }
  if (!isCountMethod(line.countMethod)) {
    throw new Error("This line uses an unknown counting method.");
  }
  if (line.countMethod === COUNT_METHODS.WEIGHT) {
    const stored = parseWeightJson(line.weightJson);
    if (!stored) {
      throw new Error(
        "This weight count is missing its scale readings. Save it again before submitting.",
      );
    }
    const result = calculateStockMeasure({
      method: COUNT_METHODS.WEIGHT,
      stockUnit,
      fullCount: stored.fullCount,
      size: stored.kind === "LIQUID" ? stored.capacity : stored.bagWeight,
      sizeUnit: stored.kind === "LIQUID" ? stored.capacityUnit : stored.bagWeightUnit,
      weight: {
        kind: stored.kind,
        emptyWeightG: stored.emptyWeightG,
        fullWeightG: stored.fullWeightG,
        bottles: stored.bottles.map((bottle) => ({ weightG: bottle.weightG })),
        containers: stored.containers.map((container) => ({
          mode: container.mode,
          grossWeightG: container.grossWeightG,
          tareWeightG: container.tareWeightG,
          netWeightG: container.mode === "NET" ? container.netWeightG : null,
        })),
      },
    });
    if (!result.ok) throw new Error(result.error);
    if (
      Math.abs(roundStockQty(result.countedQty) - roundStockQty(line.countedQty)) >
      0.001
    ) {
      throw new Error(
        "A counted quantity does not match its measurement. Save that line again before submitting.",
      );
    }
    return;
  }
  const result = calculateStockMeasure({
    method: line.countMethod,
    stockUnit,
    fullCount: line.fullCount,
    size: line.measureSize,
    sizeUnit: line.measureSizeUnit,
    looseQty: line.looseQty,
    opened: parseOpenedJson(line.openedJson),
  });
  if (!result.ok) throw new Error(result.error);
  if (
    Math.abs(roundStockQty(result.countedQty) - roundStockQty(line.countedQty)) >
    0.001
  ) {
    throw new Error(
      "A counted quantity does not match its measurement. Save that line again before submitting.",
    );
  }
}

export function defaultSizeForMethod(
  method: string,
  item: {
    unit: string;
    defaultContainerCapacity?: number | null;
    defaultContainerUnit?: string | null;
    defaultUnitsPerPack?: number | null;
    defaultBagWeight?: number | null;
    defaultBagWeightUnit?: string | null;
    weighKind?: string | null;
  },
): { size: number | null; sizeUnit: string | null } {
  if (method === COUNT_METHODS.PACK) {
    return {
      size: item.defaultUnitsPerPack ?? null,
      sizeUnit: item.unit,
    };
  }
  if (method === COUNT_METHODS.LIQUID) {
    const unit = canonicalUnit(item.defaultContainerUnit || item.unit);
    return {
      size: item.defaultContainerCapacity ?? null,
      sizeUnit: unit === "ml" ? "ml" : "L",
    };
  }
  if (method === COUNT_METHODS.BULK || (method === COUNT_METHODS.WEIGHT && item.weighKind === "BULK")) {
    const unit = canonicalUnit(item.defaultBagWeightUnit || item.unit);
    return {
      size: item.defaultBagWeight ?? null,
      sizeUnit: unit === "g" ? "g" : "kg",
    };
  }
  if (method === COUNT_METHODS.WEIGHT) {
    const unit = canonicalUnit(item.defaultContainerUnit || item.unit);
    return {
      size: item.defaultContainerCapacity ?? null,
      sizeUnit: unit === "ml" ? "ml" : "L",
    };
  }
  return { size: null, sizeUnit: null };
}
