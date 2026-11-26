import { prisma } from "@/lib/db";
import { LINE_SOURCE, ROLES, STOCK_TAKE_STATUS } from "@/lib/constants";
import {
  calculateStockMeasure,
  roundStockQty,
  type CountRequest,
  type MeasureSuccess,
} from "@/lib/stock-measure";
import { buildCountReconciliationSnapshot } from "@/lib/stock-reconciliation";

export class StockCountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockCountError";
  }
}

export type CountActor = {
  id: string;
  role: string;
  outletId: string | null;
};

function assertCountAccess(user: CountActor, outletId: string) {
  if (user.role === ROLES.SUPER_ADMIN) return;
  if (!user.outletId || user.outletId !== outletId) {
    throw new StockCountError("You do not have access to this outlet.");
  }
}

/**
 * Saves one counted line. Outlet stock is left untouched until the stock take
 * is submitted through the existing submit path.
 */
export async function recordStockCount(options: {
  user: CountActor;
  stockTakeId: string;
  itemId: string;
  request: CountRequest;
  unitPrice?: number | null;
  canEditPrice?: boolean;
}): Promise<
  MeasureSuccess & {
    lineId: string;
    unitPrice: number;
    expectedQty: number;
    varianceQty: number;
    financialVariance: number | null;
    reconciliationStatus: string;
  }
> {
  const stockTake = await prisma.stockTake.findUnique({
    where: { id: options.stockTakeId },
  });
  if (!stockTake) throw new StockCountError("Stock take not found.");
  assertCountAccess(options.user, stockTake.outletId);
  if (stockTake.status === STOCK_TAKE_STATUS.SUBMITTED) {
    throw new StockCountError("This stock take has already been submitted.");
  }
  if (!options.itemId) throw new StockCountError("Pick a product to count.");

  const [item, outletStock] = await Promise.all([
    prisma.inventoryItem.findUnique({ where: { id: options.itemId } }),
    prisma.outletStock.findUnique({
      where: {
        outletId_itemId: {
          outletId: stockTake.outletId,
          itemId: options.itemId,
        },
      },
    }),
  ]);
  if (!item || !item.isActive) {
    throw new StockCountError("That product is not available to count.");
  }

  const measured = calculateStockMeasure({
    ...options.request,
    stockUnit: item.unit,
  });
  if (!measured.ok) throw new StockCountError(measured.error);

  const previousQty = outletStock?.quantity ?? 0;
  const previousPrice = outletStock?.unitPrice || item.referencePrice;
  const requested = options.unitPrice;
  const price =
    options.canEditPrice &&
    requested !== null &&
    requested !== undefined &&
    Number.isFinite(requested) &&
    requested >= 0
      ? roundStockQty(requested)
      : roundStockQty(previousPrice);

  if (!Number.isFinite(price) || price < 0) {
    throw new StockCountError("Price must be zero or more.");
  }

  const countedQty = roundStockQty(measured.countedQty);
  const now = new Date();

  const reconciliation = await buildCountReconciliationSnapshot({
    outletId: stockTake.outletId,
    itemId: item.id,
    area: stockTake.area,
    countedQty,
  });

  // Keep stock-take-level baseline pointers fresh while draft counting proceeds.
  if (
    reconciliation.previousStockTakeId &&
    !stockTake.previousStockTakeId
  ) {
    await prisma.stockTake.update({
      where: { id: stockTake.id },
      data: {
        previousStockTakeId: reconciliation.previousStockTakeId,
        reconciliationFrom: (() => {
          try {
            const parsed = JSON.parse(reconciliation.breakdownJson);
            return parsed?.periodFrom ? new Date(parsed.periodFrom) : null;
          } catch {
            return null;
          }
        })(),
      },
    });
  }

  const measurement = {
    countedQty,
    unitPrice: price,
    source: LINE_SOURCE.MANUAL,
    countMethod: measured.method,
    measureQuality: measured.quality,
    fullCount: measured.fullCount,
    measureSize: measured.size,
    measureSizeUnit: measured.sizeUnit,
    looseQty: measured.looseQty,
    openedJson: measured.opened.length > 0 ? JSON.stringify(measured.opened) : null,
    weightJson: measured.weight ? JSON.stringify(measured.weight) : null,
    measuredById: options.user.id,
    measuredAt: now,
    expectedQty: reconciliation.expectedQty,
    movementCutoffAt: reconciliation.movementCutoffAt,
    varianceQty: reconciliation.varianceQty,
    unitCostSnapshot: reconciliation.unitCostSnapshot,
    financialVariance: reconciliation.financialVariance,
    reconciliationStatus: reconciliation.reconciliationStatus,
    openingQty: reconciliation.openingQty,
    openingSource: reconciliation.openingSource,
    recordedQtyAtCount: reconciliation.recordedQtyAtCount,
    ledgerDiscrepancy: reconciliation.ledgerDiscrepancy,
    breakdownJson: reconciliation.breakdownJson,
    // Clear submit-time fields when recounting.
    interveningChange: null,
    adjustedQty: null,
    submitReviewReason: null,
  };

  const line = await prisma.stockTakeLine.upsert({
    where: {
      stockTakeId_itemId: {
        stockTakeId: stockTake.id,
        itemId: item.id,
      },
    },
    create: {
      stockTakeId: stockTake.id,
      itemId: item.id,
      previousQty,
      previousPrice,
      ...measurement,
    },
    update: measurement,
  });

  return {
    ...measured,
    countedQty,
    lineId: line.id,
    unitPrice: line.unitPrice,
    expectedQty: reconciliation.expectedQty,
    varianceQty: reconciliation.varianceQty,
    financialVariance: reconciliation.financialVariance,
    reconciliationStatus: reconciliation.reconciliationStatus,
  };
}
