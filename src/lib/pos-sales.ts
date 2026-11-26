import {
  POS_LINE_MAPPED_TYPE,
  POS_MAPPING_TARGET,
  POS_SOURCE_PROVIDER,
  POS_TRANSACTION_STATUS,
  ROLES,
  STOCK_MOVEMENT_REFERENCE,
  STOCK_MOVEMENT_TYPE,
  type PosLineMappedType,
  type PosMappingTarget,
  type PosSourceProvider,
  type PosTransactionStatus,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatQty } from "@/lib/format";
import { createStockMovement } from "@/lib/stock-movements";
import { toStockQuantity } from "@/lib/units";

/** Minimal actor — mirrors wastage so scripts can call without auth imports. */
export type PosSalesActor = {
  id: string;
  role: string;
  outletId: string | null;
};

function isSuperAdmin(user: PosSalesActor) {
  return user.role === ROLES.SUPER_ADMIN;
}

function assertOutletAccess(user: PosSalesActor, outletId: string) {
  if (isSuperAdmin(user)) return;
  if (user.outletId !== outletId) {
    throw new Error("You do not have access to this outlet.");
  }
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function round6(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export type PosSaleLineInput = {
  externalProductId: string;
  productName?: string | null;
  quantitySold: number;
  /**
   * Direct catalogue selection for SIMULATION (bypasses PosProductMapping).
   * When omitted, the line is resolved via an explicit POS product mapping.
   */
  targetType?: "DISH" | "ITEM" | null;
  dishId?: string | null;
  itemId?: string | null;
  /** For ITEM targets: stock units per one sold unit. Defaults to 1. */
  quantityPerSale?: number | null;
};

export type ProcessPosTransactionInput = {
  outletId: string;
  externalId: string;
  sourceProvider?: string;
  transactionAt?: Date | string | null;
  note?: string | null;
  lines: PosSaleLineInput[];
  /**
   * When true, refuse non-demo outlets. Optional sandbox-only guard —
   * the main simulator targets existing inventory and leaves this false.
   */
  requireDemoOutlet?: boolean;
};

export type ConsumptionContribution = {
  externalProductId: string;
  productName: string | null;
  mappedType: PosLineMappedType;
  dishId: string | null;
  dishName: string | null;
  quantitySold: number;
  recipeQuantity: number | null;
  recipeUnit: string | null;
  convertedQuantity: number;
  conversionNote: string;
};

export type AggregatedConsumption = {
  itemId: string;
  itemName: string;
  itemSku: string;
  unit: string;
  quantityBefore: number;
  consumption: number;
  quantityAfter: number;
  contributions: ConsumptionContribution[];
};

export type PosPreviewResult =
  | {
      ok: true;
      outletId: string;
      outletName: string;
      lines: Array<{
        externalProductId: string;
        productName: string | null;
        quantitySold: number;
        mappedType: PosLineMappedType;
        dishId: string | null;
        dishName: string | null;
        itemId: string | null;
        itemName: string | null;
        mappingId: string | null;
      }>;
      consumptions: AggregatedConsumption[];
    }
  | {
      ok: false;
      error: string;
      status?: PosTransactionStatus;
      reviewReason?: string;
    };

export type ProcessPosTransactionResult =
  | {
      ok: true;
      transactionId: string;
      status: typeof POS_TRANSACTION_STATUS.PROCESSED;
      consumptions: AggregatedConsumption[];
      alreadyProcessed?: boolean;
    }
  | {
      ok: false;
      error: string;
      status?: PosTransactionStatus;
      transactionId?: string;
      reviewReason?: string;
    };

type ResolvedLine = {
  externalProductId: string;
  productName: string | null;
  quantitySold: number;
  mappedType: PosLineMappedType;
  mappingId: string | null;
  dishId: string | null;
  dishName: string | null;
  itemId: string | null;
  itemName: string | null;
  contributions: Array<{
    itemId: string;
    itemName: string;
    itemSku: string;
    stockUnit: string;
    unitsPerStockUnit: number | null;
    recipeQuantity: number | null;
    recipeUnit: string | null;
    convertedQuantity: number;
    conversionNote: string;
  }>;
};

type ResolveOk = { ok: true; lines: ResolvedLine[]; consumptions: AggregatedConsumption[] };
type ResolveErr = {
  ok: false;
  error: string;
  status: PosTransactionStatus;
  reviewReason: string;
};

/**
 * Resolve mappings and compute aggregated stock-unit consumption for a sale.
 * Does not mutate inventory — safe for preview and for process validation.
 */
async function resolveSaleConsumption(
  outletId: string,
  sourceProvider: PosSourceProvider,
  lines: PosSaleLineInput[],
): Promise<ResolveOk | ResolveErr> {
  if (!lines.length) {
    return {
      ok: false,
      error: "Add at least one sold product.",
      status: POS_TRANSACTION_STATUS.FAILED,
      reviewReason: "No sale lines.",
    };
  }

  const normalized: PosSaleLineInput[] = [];
  for (const line of lines) {
    const externalProductId = String(line.externalProductId ?? "").trim();
    const quantitySold = Number(line.quantitySold);
    const targetType =
      line.targetType === POS_MAPPING_TARGET.DISH ||
      line.targetType === POS_MAPPING_TARGET.ITEM
        ? line.targetType
        : null;
    if (!externalProductId) {
      return {
        ok: false,
        error: "Each sale line needs a POS product id.",
        status: POS_TRANSACTION_STATUS.FAILED,
        reviewReason: "Missing external product id.",
      };
    }
    if (!Number.isFinite(quantitySold) || quantitySold <= 0) {
      return {
        ok: false,
        error: `Invalid sale quantity for ${externalProductId}. Quantity must be greater than zero.`,
        status: POS_TRANSACTION_STATUS.FAILED,
        reviewReason: `Invalid quantity for ${externalProductId}.`,
      };
    }
    normalized.push({
      externalProductId,
      productName: line.productName ?? null,
      quantitySold: round6(quantitySold),
      targetType,
      dishId: String(line.dishId ?? "").trim() || null,
      itemId: String(line.itemId ?? "").trim() || null,
      quantityPerSale:
        line.quantityPerSale === null || line.quantityPerSale === undefined
          ? null
          : Number(line.quantityPerSale),
    });
  }

  const mappedProductIds = normalized
    .filter((l) => !l.targetType)
    .map((l) => l.externalProductId);
  const mappings =
    mappedProductIds.length === 0
      ? []
      : await prisma.posProductMapping.findMany({
          where: {
            outletId,
            sourceProvider,
            externalProductId: { in: mappedProductIds },
            isActive: true,
          },
          include: {
            dish: {
              include: {
                ingredients: {
                  include: {
                    item: {
                      select: {
                        id: true,
                        name: true,
                        sku: true,
                        unit: true,
                        supplierPackQty: true,
                        isActive: true,
                      },
                    },
                  },
                },
              },
            },
            item: {
              select: {
                id: true,
                name: true,
                sku: true,
                unit: true,
                supplierPackQty: true,
                isActive: true,
              },
            },
          },
        });
  const mappingByProduct = new Map(
    mappings.map((m) => [m.externalProductId, m] as const),
  );

  const directDishIds = [
    ...new Set(
      normalized
        .filter((l) => l.targetType === POS_MAPPING_TARGET.DISH && l.dishId)
        .map((l) => l.dishId as string),
    ),
  ];
  const directItemIds = [
    ...new Set(
      normalized
        .filter((l) => l.targetType === POS_MAPPING_TARGET.ITEM && l.itemId)
        .map((l) => l.itemId as string),
    ),
  ];
  const directDishes =
    directDishIds.length === 0
      ? []
      : await prisma.dish.findMany({
          where: { id: { in: directDishIds } },
          include: {
            ingredients: {
              include: {
                item: {
                  select: {
                    id: true,
                    name: true,
                    sku: true,
                    unit: true,
                    supplierPackQty: true,
                    isActive: true,
                  },
                },
              },
            },
          },
        });
  const directDishById = new Map(directDishes.map((d) => [d.id, d] as const));
  const directItems =
    directItemIds.length === 0
      ? []
      : await prisma.inventoryItem.findMany({
          where: { id: { in: directItemIds } },
          select: {
            id: true,
            name: true,
            sku: true,
            unit: true,
            supplierPackQty: true,
            isActive: true,
          },
        });
  const directItemById = new Map(directItems.map((i) => [i.id, i] as const));

  const resolved: ResolvedLine[] = [];
  const aggregate = new Map<
    string,
    {
      itemId: string;
      itemName: string;
      itemSku: string;
      unit: string;
      consumption: number;
      contributions: ConsumptionContribution[];
    }
  >();

  function addContribution(
    itemId: string,
    itemName: string,
    itemSku: string,
    unit: string,
    qty: number,
    contribution: ConsumptionContribution,
  ) {
    const existing = aggregate.get(itemId);
    if (existing) {
      existing.consumption = round6(existing.consumption + qty);
      existing.contributions.push(contribution);
    } else {
      aggregate.set(itemId, {
        itemId,
        itemName,
        itemSku,
        unit,
        consumption: round6(qty),
        contributions: [contribution],
      });
    }
  }

  for (const line of normalized) {
    // Direct catalogue selection (simulation UI) — no PosProductMapping required.
    if (line.targetType === POS_MAPPING_TARGET.DISH) {
      const dish = line.dishId ? directDishById.get(line.dishId) : null;
      if (!dish) {
        return {
          ok: false,
          error: `Dish not found for ${line.externalProductId}.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing dish for ${line.externalProductId}`,
        };
      }
      if (!dish.isActive) {
        return {
          ok: false,
          error: `Dish "${dish.name}" is inactive.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Inactive dish for ${line.externalProductId}`,
        };
      }
      if (!dish.ingredients.length) {
        return {
          ok: false,
          error: `Dish "${dish.name}" has no recipe. Add ingredients before selling.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing recipe for dish ${dish.name}`,
        };
      }
      const displayName = line.productName?.trim() || dish.name;
      const contributions: ResolvedLine["contributions"] = [];
      for (const ing of dish.ingredients) {
        if (!ing.item || !ing.item.isActive) {
          return {
            ok: false,
            error: `Recipe for "${dish.name}" references a missing or inactive ingredient.`,
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: `Missing ingredient on ${dish.name}`,
          };
        }
        const recipeQty = Number(ing.quantity) * line.quantitySold;
        if (!Number.isFinite(recipeQty) || recipeQty <= 0) {
          return {
            ok: false,
            error: `Invalid recipe quantity for ${ing.item.name} on ${dish.name}.`,
            status: POS_TRANSACTION_STATUS.FAILED,
            reviewReason: `Invalid recipe quantity for ${ing.item.name}`,
          };
        }
        const converted = toStockQuantity(recipeQty, ing.unit, ing.item.unit, {
          unitsPerStockUnit: ing.item.supplierPackQty,
        });
        if (!converted.ok) {
          return {
            ok: false,
            error: `Incompatible units for ${ing.item.name} on ${dish.name}: ${converted.error}`,
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: `Incompatible units: ${ing.item.name} (${ing.unit} → ${ing.item.unit})`,
          };
        }
        const conversionNote = `${formatQty(recipeQty)} ${ing.unit} → ${formatQty(converted.quantity)} ${ing.item.unit}`;
        contributions.push({
          itemId: ing.item.id,
          itemName: ing.item.name,
          itemSku: ing.item.sku,
          stockUnit: ing.item.unit,
          unitsPerStockUnit: ing.item.supplierPackQty,
          recipeQuantity: recipeQty,
          recipeUnit: ing.unit,
          convertedQuantity: converted.quantity,
          conversionNote,
        });
        addContribution(
          ing.item.id,
          ing.item.name,
          ing.item.sku,
          ing.item.unit,
          converted.quantity,
          {
            externalProductId: line.externalProductId,
            productName: displayName,
            mappedType: POS_LINE_MAPPED_TYPE.DISH,
            dishId: dish.id,
            dishName: dish.name,
            quantitySold: line.quantitySold,
            recipeQuantity: recipeQty,
            recipeUnit: ing.unit,
            convertedQuantity: converted.quantity,
            conversionNote,
          },
        );
      }
      resolved.push({
        externalProductId: line.externalProductId,
        productName: displayName,
        quantitySold: line.quantitySold,
        mappedType: POS_LINE_MAPPED_TYPE.DISH,
        mappingId: null,
        dishId: dish.id,
        dishName: dish.name,
        itemId: null,
        itemName: null,
        contributions,
      });
      continue;
    }

    if (line.targetType === POS_MAPPING_TARGET.ITEM) {
      const item = line.itemId ? directItemById.get(line.itemId) : null;
      if (!item) {
        return {
          ok: false,
          error: `Inventory item not found for ${line.externalProductId}.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing item for ${line.externalProductId}`,
        };
      }
      if (!item.isActive) {
        return {
          ok: false,
          error: `Item "${item.name}" is inactive.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Inactive item for ${line.externalProductId}`,
        };
      }
      const perSale = Number(line.quantityPerSale ?? 1);
      if (!Number.isFinite(perSale) || perSale <= 0) {
        return {
          ok: false,
          error: `Invalid quantity-per-sale for ${item.name}.`,
          status: POS_TRANSACTION_STATUS.FAILED,
          reviewReason: `Invalid quantityPerSale for ${line.externalProductId}`,
        };
      }
      const displayName = line.productName?.trim() || item.name;
      const convertedQty = round6(perSale * line.quantitySold);
      const conversionNote = `${formatQty(line.quantitySold)} × ${formatQty(perSale)} ${item.unit}`;
      addContribution(
        item.id,
        item.name,
        item.sku,
        item.unit,
        convertedQty,
        {
          externalProductId: line.externalProductId,
          productName: displayName,
          mappedType: POS_LINE_MAPPED_TYPE.ITEM,
          dishId: null,
          dishName: null,
          quantitySold: line.quantitySold,
          recipeQuantity: perSale,
          recipeUnit: item.unit,
          convertedQuantity: convertedQty,
          conversionNote,
        },
      );
      resolved.push({
        externalProductId: line.externalProductId,
        productName: displayName,
        quantitySold: line.quantitySold,
        mappedType: POS_LINE_MAPPED_TYPE.ITEM,
        mappingId: null,
        dishId: null,
        dishName: null,
        itemId: item.id,
        itemName: item.name,
        contributions: [
          {
            itemId: item.id,
            itemName: item.name,
            itemSku: item.sku,
            stockUnit: item.unit,
            unitsPerStockUnit: item.supplierPackQty,
            recipeQuantity: perSale,
            recipeUnit: item.unit,
            convertedQuantity: convertedQty,
            conversionNote,
          },
        ],
      });
      continue;
    }

    const mapping = mappingByProduct.get(line.externalProductId);
    if (!mapping) {
      return {
        ok: false,
        error: `Unmapped POS product: ${line.externalProductId}${line.productName ? ` (${line.productName})` : ""}. Map it before processing.`,
        status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
        reviewReason: `Unmapped POS product: ${line.externalProductId}`,
      };
    }

    const displayName =
      line.productName?.trim() ||
      mapping.externalName ||
      mapping.dish?.name ||
      mapping.item?.name ||
      line.externalProductId;

    if (mapping.targetType === POS_MAPPING_TARGET.DISH) {
      if (!mapping.dishId || !mapping.dish) {
        return {
          ok: false,
          error: `Mapping for ${line.externalProductId} points to a missing dish.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing dish for ${line.externalProductId}`,
        };
      }
      if (!mapping.dish.isActive) {
        return {
          ok: false,
          error: `Dish "${mapping.dish.name}" is inactive.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Inactive dish for ${line.externalProductId}`,
        };
      }
      if (!mapping.dish.ingredients.length) {
        return {
          ok: false,
          error: `Dish "${mapping.dish.name}" has no recipe. Add ingredients before selling.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing recipe for dish ${mapping.dish.name}`,
        };
      }

      const contributions: ResolvedLine["contributions"] = [];
      for (const ing of mapping.dish.ingredients) {
        if (!ing.item || !ing.item.isActive) {
          return {
            ok: false,
            error: `Recipe for "${mapping.dish.name}" references a missing or inactive ingredient.`,
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: `Missing ingredient on ${mapping.dish.name}`,
          };
        }
        const recipeQty = Number(ing.quantity) * line.quantitySold;
        if (!Number.isFinite(recipeQty) || recipeQty <= 0) {
          return {
            ok: false,
            error: `Invalid recipe quantity for ${ing.item.name} on ${mapping.dish.name}.`,
            status: POS_TRANSACTION_STATUS.FAILED,
            reviewReason: `Invalid recipe quantity for ${ing.item.name}`,
          };
        }
        const converted = toStockQuantity(
          recipeQty,
          ing.unit,
          ing.item.unit,
          { unitsPerStockUnit: ing.item.supplierPackQty },
        );
        if (!converted.ok) {
          return {
            ok: false,
            error: `Incompatible units for ${ing.item.name} on ${mapping.dish.name}: ${converted.error}`,
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: `Incompatible units: ${ing.item.name} (${ing.unit} → ${ing.item.unit})`,
          };
        }

        const conversionNote = `${formatQty(recipeQty)} ${ing.unit} → ${formatQty(converted.quantity)} ${ing.item.unit}`;
        contributions.push({
          itemId: ing.item.id,
          itemName: ing.item.name,
          itemSku: ing.item.sku,
          stockUnit: ing.item.unit,
          unitsPerStockUnit: ing.item.supplierPackQty,
          recipeQuantity: recipeQty,
          recipeUnit: ing.unit,
          convertedQuantity: converted.quantity,
          conversionNote,
        });

        addContribution(
          ing.item.id,
          ing.item.name,
          ing.item.sku,
          ing.item.unit,
          converted.quantity,
          {
            externalProductId: line.externalProductId,
            productName: displayName,
            mappedType: POS_LINE_MAPPED_TYPE.DISH,
            dishId: mapping.dish.id,
            dishName: mapping.dish.name,
            quantitySold: line.quantitySold,
            recipeQuantity: recipeQty,
            recipeUnit: ing.unit,
            convertedQuantity: converted.quantity,
            conversionNote,
          },
        );
      }

      resolved.push({
        externalProductId: line.externalProductId,
        productName: displayName,
        quantitySold: line.quantitySold,
        mappedType: POS_LINE_MAPPED_TYPE.DISH,
        mappingId: mapping.id,
        dishId: mapping.dish.id,
        dishName: mapping.dish.name,
        itemId: null,
        itemName: null,
        contributions,
      });
      continue;
    }

    if (mapping.targetType === POS_MAPPING_TARGET.ITEM) {
      if (!mapping.itemId || !mapping.item) {
        return {
          ok: false,
          error: `Mapping for ${line.externalProductId} points to a missing inventory item.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Missing item for ${line.externalProductId}`,
        };
      }
      if (!mapping.item.isActive) {
        return {
          ok: false,
          error: `Item "${mapping.item.name}" is inactive.`,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: `Inactive item for ${line.externalProductId}`,
        };
      }
      const perSale = Number(mapping.quantityPerSale);
      if (!Number.isFinite(perSale) || perSale <= 0) {
        return {
          ok: false,
          error: `Invalid quantity-per-sale for ${mapping.item.name}.`,
          status: POS_TRANSACTION_STATUS.FAILED,
          reviewReason: `Invalid quantityPerSale for ${line.externalProductId}`,
        };
      }
      const convertedQty = round6(perSale * line.quantitySold);
      const conversionNote = `${formatQty(line.quantitySold)} × ${formatQty(perSale)} ${mapping.item.unit}`;

      addContribution(
        mapping.item.id,
        mapping.item.name,
        mapping.item.sku,
        mapping.item.unit,
        convertedQty,
        {
          externalProductId: line.externalProductId,
          productName: displayName,
          mappedType: POS_LINE_MAPPED_TYPE.ITEM,
          dishId: null,
          dishName: null,
          quantitySold: line.quantitySold,
          recipeQuantity: perSale,
          recipeUnit: mapping.item.unit,
          convertedQuantity: convertedQty,
          conversionNote,
        },
      );

      resolved.push({
        externalProductId: line.externalProductId,
        productName: displayName,
        quantitySold: line.quantitySold,
        mappedType: POS_LINE_MAPPED_TYPE.ITEM,
        mappingId: mapping.id,
        dishId: null,
        dishName: null,
        itemId: mapping.item.id,
        itemName: mapping.item.name,
        contributions: [
          {
            itemId: mapping.item.id,
            itemName: mapping.item.name,
            itemSku: mapping.item.sku,
            stockUnit: mapping.item.unit,
            unitsPerStockUnit: mapping.item.supplierPackQty,
            recipeQuantity: perSale,
            recipeUnit: mapping.item.unit,
            convertedQuantity: convertedQty,
            conversionNote,
          },
        ],
      });
      continue;
    }

    return {
      ok: false,
      error: `Unsupported mapping target for ${line.externalProductId}.`,
      status: POS_TRANSACTION_STATUS.FAILED,
      reviewReason: `Unsupported mapping target: ${mapping.targetType}`,
    };
  }

  const itemIds = [...aggregate.keys()];
  const stocks = await prisma.outletStock.findMany({
    where: { outletId, itemId: { in: itemIds } },
  });
  const stockByItem = new Map(stocks.map((s) => [s.itemId, s] as const));

  const consumptions: AggregatedConsumption[] = [];
  const insufficient: string[] = [];

  for (const row of aggregate.values()) {
    const stock = stockByItem.get(row.itemId);
    const before = stock?.quantity ?? 0;
    const after = round6(before - row.consumption);
    if (!stock || before < row.consumption) {
      insufficient.push(
        `${row.itemName}: need ${formatQty(row.consumption)} ${row.unit}, have ${formatQty(before)} ${row.unit}`,
      );
    }
    consumptions.push({
      itemId: row.itemId,
      itemName: row.itemName,
      itemSku: row.itemSku,
      unit: row.unit,
      quantityBefore: round2(before),
      consumption: round6(row.consumption),
      quantityAfter: round2(after),
      contributions: row.contributions,
    });
  }

  consumptions.sort((a, b) => a.itemName.localeCompare(b.itemName));

  if (insufficient.length) {
    return {
      ok: false,
      error: `Insufficient recorded stock. V1 does not partially apply sales or allow negative stock. ${insufficient.join("; ")}`,
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      reviewReason: `Insufficient stock: ${insufficient.join("; ")}`,
    };
  }

  return { ok: true, lines: resolved, consumptions };
}

/** Preview ingredient consumption without writing stock. */
export async function previewPosSale(
  user: PosSalesActor,
  input: ProcessPosTransactionInput,
): Promise<PosPreviewResult> {
  const outletId = String(input.outletId ?? "").trim();
  const sourceRaw = String(
    input.sourceProvider ?? POS_SOURCE_PROVIDER.SIMULATION,
  ).trim();

  if (!outletId) {
    return { ok: false, error: "Choose an outlet." };
  }
  try {
    assertOutletAccess(user, outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (
    !isSuperAdmin(user) &&
    input.outletId &&
    String(input.outletId).trim() !== user.outletId
  ) {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (!(Object.values(POS_SOURCE_PROVIDER) as string[]).includes(sourceRaw)) {
    return {
      ok: false,
      error: `Unsupported POS source provider: ${sourceRaw}`,
      status: POS_TRANSACTION_STATUS.FAILED,
    };
  }
  const sourceProvider = sourceRaw as PosSourceProvider;

  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { id: true, name: true, isActive: true, isDemo: true },
  });
  if (!outlet || !outlet.isActive) {
    return { ok: false, error: "That outlet no longer exists." };
  }
  if (input.requireDemoOutlet && !outlet.isDemo) {
    return {
      ok: false,
      error:
        "Simulation can only run against the isolated POS demo outlet. Production inventory is protected.",
    };
  }

  const resolved = await resolveSaleConsumption(
    outletId,
    sourceProvider,
    input.lines ?? [],
  );
  if (!resolved.ok) {
    return {
      ok: false,
      error: resolved.error,
      status: resolved.status,
      reviewReason: resolved.reviewReason,
    };
  }

  return {
    ok: true,
    outletId: outlet.id,
    outletName: outlet.name,
    lines: resolved.lines.map((l) => ({
      externalProductId: l.externalProductId,
      productName: l.productName,
      quantitySold: l.quantitySold,
      mappedType: l.mappedType,
      dishId: l.dishId,
      dishName: l.dishName,
      itemId: l.itemId,
      itemName: l.itemName,
      mappingId: l.mappingId,
    })),
    consumptions: resolved.consumptions,
  };
}

/**
 * Ingest and process a POS sale atomically.
 * Replays of an already-PROCESSED external id return success without re-deducting.
 */
export async function processPosTransaction(
  user: PosSalesActor,
  input: ProcessPosTransactionInput,
): Promise<ProcessPosTransactionResult> {
  const outletId = String(input.outletId ?? "").trim();
  const externalId = String(input.externalId ?? "").trim();
  const sourceRaw = String(
    input.sourceProvider ?? POS_SOURCE_PROVIDER.SIMULATION,
  ).trim();
  const note = String(input.note ?? "").trim() || null;

  if (!outletId) {
    return { ok: false, error: "Choose an outlet." };
  }
  if (!externalId) {
    return { ok: false, error: "External transaction id is required." };
  }
  try {
    assertOutletAccess(user, outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (
    !isSuperAdmin(user) &&
    input.outletId &&
    String(input.outletId).trim() !== user.outletId
  ) {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (!(Object.values(POS_SOURCE_PROVIDER) as string[]).includes(sourceRaw)) {
    return {
      ok: false,
      error: `Unsupported POS source provider: ${sourceRaw}. Unsupported types are not treated as completed sales.`,
      status: POS_TRANSACTION_STATUS.FAILED,
    };
  }
  const sourceProvider = sourceRaw as PosSourceProvider;

  // Live connectors reserved; SIMULATION + CSV imports are supported.
  if (
    sourceProvider !== POS_SOURCE_PROVIDER.SIMULATION &&
    sourceProvider !== POS_SOURCE_PROVIDER.CSV
  ) {
    return {
      ok: false,
      error: `${sourceProvider} live integration is not enabled. Use SIMULATION or CSV import.`,
      status: POS_TRANSACTION_STATUS.FAILED,
    };
  }

  const transactionAt = input.transactionAt
    ? new Date(input.transactionAt)
    : new Date();
  if (Number.isNaN(transactionAt.getTime())) {
    return { ok: false, error: "Invalid transaction timestamp." };
  }

  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { id: true, name: true, isActive: true, isDemo: true },
  });
  if (!outlet || !outlet.isActive) {
    return { ok: false, error: "That outlet no longer exists." };
  }
  if (input.requireDemoOutlet && !outlet.isDemo) {
    return {
      ok: false,
      error:
        "Simulation can only run against the isolated POS demo outlet. Production inventory is protected.",
    };
  }

  // Fast-path idempotency before opening a write transaction.
  const existing = await prisma.posTransaction.findUnique({
    where: {
      sourceProvider_outletId_externalId: {
        sourceProvider,
        outletId,
        externalId,
      },
    },
    include: {
      consumptions: {
        include: {
          item: { select: { id: true, name: true, sku: true, unit: true } },
        },
      },
    },
  });
  if (existing?.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return {
      ok: true,
      transactionId: existing.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      alreadyProcessed: true,
      consumptions: existing.consumptions.map((c) => ({
        itemId: c.itemId,
        itemName: c.item.name,
        itemSku: c.item.sku,
        unit: c.unit,
        quantityBefore: c.quantityBefore,
        consumption: Math.abs(c.quantityChange),
        quantityAfter: c.quantityAfter,
        contributions: safeParseContributions(c.recipeSnapshotJson),
      })),
    };
  }

  const resolved = await resolveSaleConsumption(
    outletId,
    sourceProvider,
    input.lines ?? [],
  );
  if (!resolved.ok) {
    // Persist a review/failed record when possible (unique external id).
    try {
      const saved = await prisma.$transaction(async (tx) => {
        const prior = await tx.posTransaction.findUnique({
          where: {
            sourceProvider_outletId_externalId: {
              sourceProvider,
              outletId,
              externalId,
            },
          },
        });
        if (prior?.status === POS_TRANSACTION_STATUS.PROCESSED) {
          return { kind: "processed" as const, id: prior.id };
        }
        if (prior) {
          await tx.posTransactionLine.deleteMany({
            where: { transactionId: prior.id },
          });
          const updated = await tx.posTransaction.update({
            where: { id: prior.id },
            data: {
              status: resolved.status,
              reviewReason: resolved.reviewReason,
              processedAt: null,
              note,
              transactionAt,
              lines: {
                create: (input.lines ?? []).map((l) => ({
                  externalProductId: String(l.externalProductId).trim(),
                  productName: l.productName ?? null,
                  quantitySold: Number(l.quantitySold),
                  mappedType: POS_LINE_MAPPED_TYPE.UNMAPPED,
                })),
              },
            },
          });
          return { kind: "saved" as const, id: updated.id };
        }
        const created = await tx.posTransaction.create({
          data: {
            externalId,
            sourceProvider,
            outletId,
            status: resolved.status,
            reviewReason: resolved.reviewReason,
            transactionAt,
            note,
            createdById: user.id,
            lines: {
              create: (input.lines ?? []).map((l) => ({
                externalProductId: String(l.externalProductId).trim(),
                productName: l.productName ?? null,
                quantitySold: Number(l.quantitySold),
                mappedType: POS_LINE_MAPPED_TYPE.UNMAPPED,
              })),
            },
          },
        });
        return { kind: "saved" as const, id: created.id };
      });
      if (saved.kind === "processed") {
        return {
          ok: true,
          transactionId: saved.id,
          status: POS_TRANSACTION_STATUS.PROCESSED,
          alreadyProcessed: true,
          consumptions: [],
        };
      }
      return {
        ok: false,
        error: resolved.error,
        status: resolved.status,
        transactionId: saved.id,
        reviewReason: resolved.reviewReason,
      };
    } catch {
      return {
        ok: false,
        error: resolved.error,
        status: resolved.status,
        reviewReason: resolved.reviewReason,
      };
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Serialize concurrent processors for the same external sale id.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtext(${`${sourceProvider}:${outletId}:${externalId}`})
        )
      `;

      // Claim / create the transaction row. Concurrent duplicates serialize here.
      let txn = await tx.posTransaction.findUnique({
        where: {
          sourceProvider_outletId_externalId: {
            sourceProvider,
            outletId,
            externalId,
          },
        },
      });

      if (txn?.status === POS_TRANSACTION_STATUS.PROCESSED) {
        const consumptions = await tx.posConsumption.findMany({
          where: { transactionId: txn.id },
          include: {
            item: { select: { id: true, name: true, sku: true, unit: true } },
          },
        });
        return {
          kind: "already" as const,
          transactionId: txn.id,
          consumptions: consumptions.map((c) => ({
            itemId: c.itemId,
            itemName: c.item.name,
            itemSku: c.item.sku,
            unit: c.unit,
            quantityBefore: c.quantityBefore,
            consumption: Math.abs(c.quantityChange),
            quantityAfter: c.quantityAfter,
            contributions: safeParseContributions(c.recipeSnapshotJson),
          })),
        };
      }

      if (txn) {
        await tx.posTransactionLine.deleteMany({
          where: { transactionId: txn.id },
        });
        await tx.posConsumption.deleteMany({
          where: { transactionId: txn.id },
        });
        txn = await tx.posTransaction.update({
          where: { id: txn.id },
          data: {
            status: POS_TRANSACTION_STATUS.PENDING,
            reviewReason: null,
            processedAt: null,
            note,
            transactionAt,
            createdById: user.id,
          },
        });
      } else {
        txn = await tx.posTransaction.create({
          data: {
            externalId,
            sourceProvider,
            outletId,
            status: POS_TRANSACTION_STATUS.PENDING,
            transactionAt,
            note,
            createdById: user.id,
          },
        });
      }

      for (const line of resolved.lines) {
        await tx.posTransactionLine.create({
          data: {
            transactionId: txn.id,
            externalProductId: line.externalProductId,
            productName: line.productName,
            quantitySold: line.quantitySold,
            mappedType: line.mappedType,
            dishId: line.dishId,
            itemId: line.itemId,
            mappingId: line.mappingId,
            resolutionSnapshot: JSON.stringify({
              dishName: line.dishName,
              itemName: line.itemName,
              contributions: line.contributions,
            }),
          },
        });
      }

      // Re-check stock inside the transaction and deduct atomically.
      const applied: AggregatedConsumption[] = [];
      for (const row of resolved.consumptions) {
        const stock = await tx.outletStock.findUnique({
          where: {
            outletId_itemId: { outletId, itemId: row.itemId },
          },
        });
        const before = stock?.quantity ?? 0;
        if (!stock || before < row.consumption) {
          throw new ReviewError(
            `Insufficient recorded stock for ${row.itemName}: need ${formatQty(row.consumption)} ${row.unit}, have ${formatQty(before)} ${row.unit}. V1 does not partially apply or clamp to zero.`,
          );
        }

        const depleted = await tx.outletStock.updateMany({
          where: {
            id: stock.id,
            quantity: { gte: row.consumption },
          },
          data: {
            quantity: { decrement: row.consumption },
          },
        });
        if (depleted.count !== 1) {
          const fresh = await tx.outletStock.findUnique({
            where: { id: stock.id },
            select: { quantity: true },
          });
          throw new ReviewError(
            `Insufficient recorded stock for ${row.itemName}: need ${formatQty(row.consumption)} ${row.unit}, have ${formatQty(fresh?.quantity ?? 0)} ${row.unit}.`,
          );
        }

        const after = round2(before - row.consumption);
        await createStockMovement(tx, {
          outletId,
          itemId: row.itemId,
          movementType: STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION,
          quantityChange: -round2(row.consumption),
          unit: row.unit,
          quantityBefore: round2(before),
          quantityAfter: after,
          performedById: user.id,
          referenceType: STOCK_MOVEMENT_REFERENCE.POS_TRANSACTION,
          referenceId: txn.id,
          note:
            sourceProvider === POS_SOURCE_PROVIDER.SIMULATION
              ? `SIMULATION sale ${externalId} — not real POS revenue`
              : `POS ${sourceProvider} ${externalId}`,
        });

        await tx.posConsumption.create({
          data: {
            transactionId: txn.id,
            itemId: row.itemId,
            quantityChange: -round6(row.consumption),
            unit: row.unit,
            quantityBefore: round2(before),
            quantityAfter: after,
            recipeSnapshotJson: JSON.stringify(row.contributions),
          },
        });

        applied.push({
          ...row,
          quantityBefore: round2(before),
          quantityAfter: after,
        });
      }

      // Mark processed only after all deductions succeed.
      // Concurrent claim: only one PENDING → PROCESSED wins.
      const claimed = await tx.posTransaction.updateMany({
        where: {
          id: txn.id,
          status: {
            in: [
              POS_TRANSACTION_STATUS.PENDING,
              POS_TRANSACTION_STATUS.NEEDS_REVIEW,
              POS_TRANSACTION_STATUS.FAILED,
            ],
          },
        },
        data: {
          status: POS_TRANSACTION_STATUS.PROCESSED,
          processedAt: new Date(),
          reviewReason: null,
        },
      });
      if (claimed.count !== 1) {
        throw new Error(
          "Transaction was already processed by a concurrent request.",
        );
      }

      await tx.activityLog.create({
        data: {
          userId: user.id,
          outletId,
          action: "POS_SALE_PROCESSED",
          detail: `${sourceProvider} ${externalId} · ${resolved.lines.length} line(s) · ${applied.length} ingredient(s) deducted at ${outlet.name}`,
        },
      });

      return {
        kind: "processed" as const,
        transactionId: txn.id,
        consumptions: applied,
      };
    });

    if (result.kind === "already") {
      return {
        ok: true,
        transactionId: result.transactionId,
        status: POS_TRANSACTION_STATUS.PROCESSED,
        alreadyProcessed: true,
        consumptions: result.consumptions,
      };
    }

    // Late/backdated sales must not rewrite finalized reconciliations.
    try {
      const { flagLatePosAgainstReconciliations } = await import(
        "@/lib/stock-reconciliation"
      );
      await flagLatePosAgainstReconciliations({
        outletId,
        itemIds: result.consumptions.map((c) => c.itemId),
        transactionAt,
        externalId,
      });
    } catch {
      // Non-fatal: sale already processed.
    }

    return {
      ok: true,
      transactionId: result.transactionId,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      consumptions: result.consumptions,
    };
  } catch (err) {
    if (err instanceof ReviewError) {
      try {
        const saved = await prisma.posTransaction.upsert({
          where: {
            sourceProvider_outletId_externalId: {
              sourceProvider,
              outletId,
              externalId,
            },
          },
          create: {
            externalId,
            sourceProvider,
            outletId,
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: err.message,
            transactionAt,
            note,
            createdById: user.id,
            lines: {
              create: resolved.lines.map((l) => ({
                externalProductId: l.externalProductId,
                productName: l.productName,
                quantitySold: l.quantitySold,
                mappedType: l.mappedType,
                dishId: l.dishId,
                itemId: l.itemId,
                mappingId: l.mappingId,
              })),
            },
          },
          update: {
            status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            reviewReason: err.message,
            processedAt: null,
          },
        });
        return {
          ok: false,
          error: err.message,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          transactionId: saved.id,
          reviewReason: err.message,
        };
      } catch {
        return {
          ok: false,
          error: err.message,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewReason: err.message,
        };
      }
    }
    const message =
      err instanceof Error ? err.message : "Failed to process POS sale.";
    return { ok: false, error: message, status: POS_TRANSACTION_STATUS.FAILED };
  }
}

class ReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewError";
  }
}

function safeParseContributions(json: string): ConsumptionContribution[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type UpsertPosMappingInput = {
  outletId: string;
  sourceProvider?: string;
  externalProductId: string;
  externalName?: string | null;
  targetType: string;
  dishId?: string | null;
  itemId?: string | null;
  quantityPerSale?: number;
};

export async function upsertPosProductMapping(
  user: PosSalesActor,
  input: UpsertPosMappingInput,
) {
  const outletId = String(input.outletId ?? "").trim();
  const externalProductId = String(input.externalProductId ?? "").trim();
  const sourceRaw = String(
    input.sourceProvider ?? POS_SOURCE_PROVIDER.SIMULATION,
  ).trim();
  const targetType = String(input.targetType ?? "").trim() as PosMappingTarget;

  if (!outletId) return { ok: false as const, error: "Choose an outlet." };
  try {
    assertOutletAccess(user, outletId);
  } catch {
    return { ok: false as const, error: "You do not have access to that outlet." };
  }
  if (!externalProductId) {
    return { ok: false as const, error: "External product id is required." };
  }
  if (!(Object.values(POS_SOURCE_PROVIDER) as string[]).includes(sourceRaw)) {
    return { ok: false as const, error: "Unsupported POS source provider." };
  }
  if (
    targetType !== POS_MAPPING_TARGET.DISH &&
    targetType !== POS_MAPPING_TARGET.ITEM
  ) {
    return { ok: false as const, error: "Choose dish or inventory item mapping." };
  }

  const dishId =
    targetType === POS_MAPPING_TARGET.DISH
      ? String(input.dishId ?? "").trim() || null
      : null;
  const itemId =
    targetType === POS_MAPPING_TARGET.ITEM
      ? String(input.itemId ?? "").trim() || null
      : null;

  if (targetType === POS_MAPPING_TARGET.DISH && !dishId) {
    return { ok: false as const, error: "Choose which dish to map to." };
  }
  if (targetType === POS_MAPPING_TARGET.ITEM && !itemId) {
    return { ok: false as const, error: "Choose which inventory item to map to." };
  }

  const quantityPerSale = Number(input.quantityPerSale ?? 1);
  if (
    targetType === POS_MAPPING_TARGET.ITEM &&
    (!Number.isFinite(quantityPerSale) || quantityPerSale <= 0)
  ) {
    return {
      ok: false as const,
      error: "Quantity per sale must be greater than zero.",
    };
  }

  const mapping = await prisma.posProductMapping.upsert({
    where: {
      sourceProvider_outletId_externalProductId: {
        sourceProvider: sourceRaw,
        outletId,
        externalProductId,
      },
    },
    create: {
      outletId,
      sourceProvider: sourceRaw,
      externalProductId,
      externalName: input.externalName ?? null,
      targetType,
      dishId,
      itemId,
      quantityPerSale:
        targetType === POS_MAPPING_TARGET.ITEM ? quantityPerSale : 1,
      isActive: true,
    },
    update: {
      externalName: input.externalName ?? null,
      targetType,
      dishId,
      itemId,
      quantityPerSale:
        targetType === POS_MAPPING_TARGET.ITEM ? quantityPerSale : 1,
      isActive: true,
    },
  });

  return { ok: true as const, mapping };
}

export async function listPosTransactions(
  user: PosSalesActor,
  filters: {
    outletId?: string | null;
    status?: string | null;
    sourceProvider?: string | null;
    transactionType?: string | null;
    importBatchId?: string | null;
    /** When true, only SIMULATION; when false, exclude SIMULATION. */
    simulationOnly?: boolean | null;
    take?: number;
  } = {},
) {
  const scope = isSuperAdmin(user)
    ? filters.outletId && filters.outletId !== "all"
      ? filters.outletId
      : null
    : user.outletId;

  if (!isSuperAdmin(user)) {
    if (!scope) return [];
    try {
      assertOutletAccess(user, scope);
    } catch {
      return [];
    }
  }

  return prisma.posTransaction.findMany({
    where: {
      ...(scope ? { outletId: scope } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.sourceProvider
        ? { sourceProvider: filters.sourceProvider }
        : {}),
      ...(filters.transactionType
        ? { transactionType: filters.transactionType }
        : {}),
      ...(filters.importBatchId
        ? { importBatchId: filters.importBatchId }
        : {}),
      ...(filters.simulationOnly === true
        ? { sourceProvider: POS_SOURCE_PROVIDER.SIMULATION }
        : filters.simulationOnly === false
          ? { sourceProvider: { not: POS_SOURCE_PROVIDER.SIMULATION } }
          : {}),
    },
    include: {
      outlet: { select: { id: true, name: true, isDemo: true } },
      lines: true,
      consumptions: {
        include: {
          item: { select: { id: true, name: true, sku: true, unit: true } },
        },
        orderBy: { item: { name: "asc" } },
      },
    },
    orderBy: { transactionAt: "desc" },
    take: filters.take ?? 50,
  });
}

export async function getPosTransaction(
  user: PosSalesActor,
  transactionId: string,
) {
  const txn = await prisma.posTransaction.findUnique({
    where: { id: transactionId },
    include: {
      outlet: { select: { id: true, name: true, isDemo: true } },
      importBatch: {
        select: {
          id: true,
          originalFilename: true,
          status: true,
          sourceProvider: true,
        },
      },
      originalTransaction: {
        select: { id: true, externalId: true, status: true },
      },
      reversals: {
        select: {
          id: true,
          externalId: true,
          transactionType: true,
          status: true,
        },
      },
      lines: true,
      consumptions: {
        include: {
          item: { select: { id: true, name: true, sku: true, unit: true } },
          reversals: true,
        },
        orderBy: { item: { name: "asc" } },
      },
      consumptionReversals: {
        include: {
          item: { select: { id: true, name: true, sku: true, unit: true } },
          originalConsumption: {
            select: { id: true, transactionId: true, quantityChange: true },
          },
        },
      },
    },
  });
  if (!txn) return null;
  try {
    assertOutletAccess(user, txn.outletId);
  } catch {
    return null;
  }
  return txn;
}
