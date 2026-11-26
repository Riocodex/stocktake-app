import { prisma } from "@/lib/db";
import {
  LINE_SOURCE,
  STOCK_MOVEMENT_REFERENCE,
  STOCK_MOVEMENT_TYPE,
  STOCK_TAKE_STATUS,
} from "@/lib/constants";
import type { CatalogueEntry, DetectedItem } from "@/lib/ai";
import { matchDetectedItem, type MatchCandidate } from "@/lib/matching";
import { createStockMovement } from "@/lib/stock-movements";
import { assertStoredLine } from "@/lib/stock-measure";

/**
 * Builds the prompt catalogue for an outlet: every active global item, joined
 * with that outlet's current quantity and price.
 */
export async function getCatalogueForOutlet(
  outletId: string,
): Promise<CatalogueEntry[]> {
  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { isDemo: true },
  });
  const items = await prisma.inventoryItem.findMany({
    where: {
      isActive: true,
      // Demo outlets only see fictional demo SKUs; real venues never do.
      isDemo: outlet?.isDemo === true,
    },
    include: {
      outletStock: { where: { outletId }, take: 1 },
    },
    orderBy: { name: "asc" },
  });

  return items.map((item) => {
    const stock = item.outletStock[0];
    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      brand: item.brand,
      unit: item.unit,
      packSize: item.packSize,
      aliases: item.aliases,
      referencePrice: item.referencePrice,
      currentQty: stock?.quantity ?? 0,
      currentPrice: stock?.unitPrice || item.referencePrice,
    };
  });
}

export async function nextStockTakeReference() {
  const year = new Date().getFullYear();
  const prefix = `ST-${year}-`;

  const latest = await prisma.stockTake.findFirst({
    where: { reference: { startsWith: prefix } },
    orderBy: { reference: "desc" },
    select: { reference: true },
  });

  const sequence = latest
    ? Number.parseInt(latest.reference.slice(prefix.length), 10) + 1
    : 1;

  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

export type AppliedDetection = {
  detected: DetectedItem;
  itemId: string | null;
  matchReason: string | null;
  merged: boolean;
};

/**
 * Turns raw model detections into draft stock-take lines.
 *
 * Detections that cannot be matched to the catalogue are returned as
 * `itemId: null` so the UI can ask a human to map them, rather than being
 * silently dropped or written to the wrong product.
 */
export async function applyDetectionsToStockTake(options: {
  stockTakeId: string;
  outletId: string;
  photoId: string;
  detections: DetectedItem[];
}): Promise<AppliedDetection[]> {
  const { stockTakeId, outletId, photoId, detections } = options;

  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { isDemo: true },
  });
  const items = await prisma.inventoryItem.findMany({
    where: {
      isActive: true,
      isDemo: outlet?.isDemo === true,
    },
    select: { id: true, sku: true, name: true, brand: true, aliases: true },
  });

  const candidates: MatchCandidate[] = items;
  const results: AppliedDetection[] = [];

  for (const detected of detections) {
    const match = matchDetectedItem(detected, candidates);

    // Keep a record of the raw reading either way, so nothing the model saw is
    // lost and unmatched labels can be mapped by hand later.
    await prisma.photoDetection.create({
      data: {
        photoId,
        stockTakeId,
        label: detected.label,
        quantity: detected.quantity,
        unitPrice: detected.unitPrice,
        unit: detected.unit,
        confidence: detected.confidence,
        sku: detected.sku,
        status: match ? "MATCHED" : "UNMATCHED",
        matchedItemId: match?.itemId ?? null,
        matchReason: match?.reason ?? null,
      },
    });

    if (!match) {
      results.push({ detected, itemId: null, matchReason: null, merged: false });
      continue;
    }

    const [outletStock, existingLine] = await Promise.all([
      prisma.outletStock.findUnique({
        where: { outletId_itemId: { outletId, itemId: match.itemId } },
      }),
      prisma.stockTakeLine.findUnique({
        where: { stockTakeId_itemId: { stockTakeId, itemId: match.itemId } },
      }),
    ]);

    const item = await prisma.inventoryItem.findUnique({
      where: { id: match.itemId },
      select: { referencePrice: true },
    });

    const previousQty = outletStock?.quantity ?? 0;
    const previousPrice = outletStock?.unitPrice || item?.referencePrice || 0;
    const price = detected.unitPrice ?? previousPrice;

    if (existingLine) {
      // The same product showing up in a second photo adds to the count
      // rather than overwriting it.
      await prisma.stockTakeLine.update({
        where: { id: existingLine.id },
        data: {
          countedQty: existingLine.countedQty + detected.quantity,
          unitPrice: detected.unitPrice ?? existingLine.unitPrice,
          confidence:
            existingLine.confidence === null
              ? detected.confidence
              : Math.min(existingLine.confidence, detected.confidence),
          aiLabel: `${existingLine.aiLabel ?? ""}; ${detected.label}`.slice(0, 400),
        },
      });

      results.push({
        detected,
        itemId: match.itemId,
        matchReason: match.reason,
        merged: true,
      });
      continue;
    }

    await prisma.stockTakeLine.create({
      data: {
        stockTakeId,
        itemId: match.itemId,
        photoId,
        countedQty: detected.quantity,
        previousQty,
        unitPrice: price,
        previousPrice,
        source: LINE_SOURCE.AI,
        confidence: detected.confidence,
        aiLabel: detected.label,
      },
    });

    results.push({
      detected,
      itemId: match.itemId,
      matchReason: match.reason,
      merged: false,
    });
  }

  return results;
}

/**
 * Commits a draft stock take.
 *
 * For lines with a reconciliation snapshot, the applied quantity accounts for
 * verified stock movements that happened after the physical count was saved.
 * POS consumption is never deducted again — it is already in OutletStock /
 * intervening movements.
 */
export async function submitStockTake(
  stockTakeId: string,
  options: { updatePrices?: boolean } = {},
) {
  const stockTake = await prisma.stockTake.findUnique({
    where: { id: stockTakeId },
    include: {
      lines: { include: { item: { select: { unit: true, name: true } } } },
    },
  });

  if (!stockTake) throw new Error("Stock take not found.");
  if (stockTake.status === STOCK_TAKE_STATUS.SUBMITTED) {
    throw new Error("This stock take has already been submitted.");
  }
  if (stockTake.lines.length === 0) {
    throw new Error("Add at least one counted line before submitting.");
  }

  for (const line of stockTake.lines) {
    try {
      assertStoredLine(line, line.item.unit);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid count.";
      throw new Error(`${line.item.name}: ${message}`);
    }
  }

  // Conflicting draft/submitted takes for the same outlet+area that overlap.
  const conflicting = await prisma.stockTake.findFirst({
    where: {
      id: { not: stockTakeId },
      outletId: stockTake.outletId,
      area: stockTake.area,
      status: STOCK_TAKE_STATUS.SUBMITTED,
      submittedAt: { gt: stockTake.createdAt },
    },
    select: { reference: true },
  });
  if (conflicting) {
    throw new Error(
      `Another stock take (${conflicting.reference}) was finalized after this count started. Review required — overlapping adjustments are blocked.`,
    );
  }

  const {
    computeAdjustedQuantity,
    sumInterveningMovements,
  } = await import("@/lib/stock-reconciliation");

  const now = new Date();
  const updatePrices = options.updatePrices !== false;

  // Pre-compute adjusted quantities outside the write txn where possible;
  // re-check inside for races.
  const plans: Array<{
    lineId: string;
    itemId: string;
    itemName: string;
    unit: string;
    countedQty: number;
    targetQty: number;
    interveningChange: number | null;
    expectedQty: number | null;
    hasSnapshot: boolean;
  }> = [];

  for (const line of stockTake.lines) {
    const hasSnapshot =
      line.expectedQty !== null &&
      line.expectedQty !== undefined &&
      line.movementCutoffAt !== null &&
      line.recordedQtyAtCount !== null &&
      line.recordedQtyAtCount !== undefined;

    if (!hasSnapshot) {
      // Pre-reconciliation historical lines: apply counted qty directly.
      plans.push({
        lineId: line.id,
        itemId: line.itemId,
        itemName: line.item.name,
        unit: line.item.unit,
        countedQty: line.countedQty,
        targetQty: line.countedQty,
        interveningChange: null,
        expectedQty: null,
        hasSnapshot: false,
      });
      continue;
    }

    const intervening = await sumInterveningMovements({
      outletId: stockTake.outletId,
      itemId: line.itemId,
      after: line.movementCutoffAt as Date,
      before: now,
    });
    const current = await prisma.outletStock.findUnique({
      where: {
        outletId_itemId: {
          outletId: stockTake.outletId,
          itemId: line.itemId,
        },
      },
      select: { quantity: true },
    });
    const currentQty = current?.quantity ?? 0;
    const adjusted = computeAdjustedQuantity({
      countedQty: line.countedQty,
      expectedQtyAtCount: line.expectedQty as number,
      recordedQtyAtCount: line.recordedQtyAtCount as number,
      currentRecordedQty: currentQty,
      interveningNet: intervening.net,
    });
    if (!adjusted.ok) {
      await prisma.stockTakeLine.update({
        where: { id: line.id },
        data: { submitReviewReason: adjusted.reason },
      });
      throw new Error(`${line.item.name}: ${adjusted.reason}`);
    }
    plans.push({
      lineId: line.id,
      itemId: line.itemId,
      itemName: line.item.name,
      unit: line.item.unit,
      countedQty: line.countedQty,
      targetQty: adjusted.adjustedQty,
      interveningChange: adjusted.interveningChange,
      expectedQty: line.expectedQty,
      hasSnapshot: true,
    });
  }

  await prisma.$transaction(async (tx) => {
    for (const plan of plans) {
      const line = stockTake.lines.find((l) => l.id === plan.lineId)!;
      const existing = await tx.outletStock.findUnique({
        where: {
          outletId_itemId: {
            outletId: stockTake.outletId,
            itemId: plan.itemId,
          },
        },
        include: { item: { select: { unit: true } } },
      });

      let targetQty = plan.targetQty;
      let interveningChange = plan.interveningChange;

      // Re-verify intervening movements inside the transaction.
      if (plan.hasSnapshot && line.movementCutoffAt && line.recordedQtyAtCount !== null) {
        const freshMovements = await tx.stockMovement.findMany({
          where: {
            outletId: stockTake.outletId,
            itemId: plan.itemId,
            createdAt: { gt: line.movementCutoffAt, lte: now },
          },
          select: { quantityChange: true },
        });
        const freshNet =
          Math.round(
            freshMovements.reduce((s, m) => s + m.quantityChange, 0) * 100,
          ) / 100;
        const quantityBefore = existing?.quantity ?? 0;
        const adjusted = computeAdjustedQuantity({
          countedQty: plan.countedQty,
          expectedQtyAtCount: line.expectedQty as number,
          recordedQtyAtCount: line.recordedQtyAtCount as number,
          currentRecordedQty: quantityBefore,
          interveningNet: freshNet,
        });
        if (!adjusted.ok) {
          throw new Error(`${plan.itemName}: ${adjusted.reason}`);
        }
        targetQty = adjusted.adjustedQty;
        interveningChange = adjusted.interveningChange;
      }

      const quantityBefore = existing?.quantity ?? 0;
      const quantityAfter = targetQty;
      const quantityChange =
        Math.round((quantityAfter - quantityBefore) * 100) / 100;

      const previousPrice = existing?.unitPrice ?? 0;
      const nextPrice = updatePrices
        ? line.unitPrice
        : (existing?.unitPrice ?? line.unitPrice);

      await tx.outletStock.upsert({
        where: {
          outletId_itemId: {
            outletId: stockTake.outletId,
            itemId: plan.itemId,
          },
        },
        create: {
          outletId: stockTake.outletId,
          itemId: plan.itemId,
          quantity: quantityAfter,
          unitPrice: nextPrice,
          lastCountedAt: now,
        },
        update: {
          quantity: quantityAfter,
          ...(updatePrices ? { unitPrice: line.unitPrice } : {}),
          lastCountedAt: now,
        },
      });

      await tx.stockTakeLine.update({
        where: { id: plan.lineId },
        data: {
          interveningChange,
          adjustedQty: quantityAfter,
          submitReviewReason: null,
        },
      });

      if (quantityChange !== 0) {
        const unit = existing?.item.unit ?? plan.unit;
        await createStockMovement(tx, {
          outletId: stockTake.outletId,
          itemId: plan.itemId,
          movementType: STOCK_MOVEMENT_TYPE.STOCK_TAKE_ADJUSTMENT,
          quantityChange,
          unit,
          quantityBefore,
          quantityAfter,
          performedById: stockTake.userId,
          referenceType: STOCK_MOVEMENT_REFERENCE.STOCK_TAKE_LINE,
          referenceId: plan.lineId,
          note: stockTake.reference,
          createdAt: now,
        });
      }

      if (
        updatePrices &&
        line.unitPrice > 0 &&
        Math.abs(line.unitPrice - previousPrice) > 0.005
      ) {
        await tx.priceHistory.create({
          data: {
            itemId: plan.itemId,
            outletId: stockTake.outletId,
            price: line.unitPrice,
            previousPrice: previousPrice || null,
            source: line.source,
          },
        });
      }
    }

    const submitted = await tx.stockTake.updateMany({
      where: {
        id: stockTakeId,
        status: { not: STOCK_TAKE_STATUS.SUBMITTED },
      },
      data: {
        status: STOCK_TAKE_STATUS.SUBMITTED,
        submittedAt: now,
        reconciliationAt: now,
      },
    });
    if (submitted.count !== 1) {
      throw new Error("This stock take has already been submitted.");
    }

    await tx.activityLog.create({
      data: {
        userId: stockTake.userId,
        outletId: stockTake.outletId,
        action: "STOCK_TAKE_SUBMITTED",
        detail: `${stockTake.reference} · ${stockTake.lines.length} lines · reconciliation frozen`,
      },
    });
  });

  return { lines: stockTake.lines.length };
}

/** Total value of stock currently held, optionally narrowed to one outlet. */
export async function getStockValue(outletId?: string | null) {
  const rows = await prisma.outletStock.findMany({
    where: outletId ? { outletId } : undefined,
    select: { quantity: true, unitPrice: true },
  });

  return rows.reduce((total, row) => total + row.quantity * row.unitPrice, 0);
}
