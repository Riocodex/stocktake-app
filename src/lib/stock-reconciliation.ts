import {
  OPENING_SOURCE,
  POS_TRANSACTION_STATUS,
  RECONCILIATION_QTY_TOLERANCE,
  RECONCILIATION_STATUS,
  ROLES,
  STOCK_MOVEMENT_TYPE,
  STOCK_TAKE_STATUS,
  type OpeningSource,
  type ReconciliationReason,
  type ReconciliationStatus,
  isReconciliationReason,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatQty } from "@/lib/format";
import { roundStockQty } from "@/lib/stock-measure";

export type ReconciliationActor = {
  id: string;
  role: string;
  outletId: string | null;
};

function isSuperAdmin(user: ReconciliationActor) {
  return user.role === ROLES.SUPER_ADMIN;
}

function assertOutletAccess(user: ReconciliationActor, outletId: string) {
  if (isSuperAdmin(user)) return;
  if (user.outletId !== outletId) {
    throw new Error("You do not have access to this outlet.");
  }
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function nearlyEqual(a: number, b: number, tol = RECONCILIATION_QTY_TOLERANCE) {
  return Math.abs(a - b) <= tol;
}

export type PosConsumptionDetail = {
  transactionId: string;
  externalId: string;
  sourceProvider: string;
  transactionAt: string;
  soldProduct: string;
  quantitySold: number;
  ingredientQty: number;
  unit: string;
  conversionNote: string | null;
};

export type MovementBreakdown = {
  openingQty: number | null;
  openingSource: OpeningSource;
  previousStockTakeId: string | null;
  previousStockTakeReference: string | null;
  periodFrom: string | null;
  periodTo: string;
  deliveries: number;
  transferIn: number;
  transferOut: number;
  wastage: number;
  salesConsumption: number;
  salesConsumptionReversal: number;
  manualAdjustments: number;
  stockTakeAdjustments: number;
  otherMovements: number;
  theoreticalQty: number | null;
  recordedQty: number;
  ledgerDiscrepancy: number;
  historyComplete: boolean;
  pendingPosCount: number;
  failedPosCount: number;
  posDetails: PosConsumptionDetail[];
};

export type ExpectedStockResult = {
  itemId: string;
  unit: string;
  expectedQty: number;
  recordedQty: number;
  unitCost: number | null;
  costResolved: boolean;
  movementCutoffAt: Date;
  breakdown: MovementBreakdown;
};

export type VarianceResult = {
  varianceQty: number;
  variancePercent: number | null;
  financialVariance: number | null;
  status: ReconciliationStatus;
  costResolved: boolean;
};

/** Classify physical vs expected without implying cause (theft, etc.). */
export function classifyReconciliationVariance(
  countedQty: number | null | undefined,
  expectedQty: number | null | undefined,
  unitCost: number | null | undefined,
  options: { historyComplete?: boolean } = {},
): VarianceResult {
  if (
    countedQty === null ||
    countedQty === undefined ||
    expectedQty === null ||
    expectedQty === undefined
  ) {
    return {
      varianceQty: 0,
      variancePercent: null,
      financialVariance: null,
      status: RECONCILIATION_STATUS.NOT_COUNTED,
      costResolved: false,
    };
  }

  if (options.historyComplete === false) {
    const varianceQty = roundStockQty(countedQty - expectedQty);
    const costResolved =
      unitCost !== null &&
      unitCost !== undefined &&
      Number.isFinite(unitCost) &&
      unitCost >= 0;
    return {
      varianceQty,
      variancePercent:
        Math.abs(expectedQty) > RECONCILIATION_QTY_TOLERANCE
          ? round2((varianceQty / expectedQty) * 100)
          : varianceQty === 0
            ? 0
            : null,
      financialVariance: costResolved
        ? round2(varianceQty * (unitCost as number))
        : null,
      status: RECONCILIATION_STATUS.UNRESOLVED,
      costResolved,
    };
  }

  const varianceQty = roundStockQty(countedQty - expectedQty);
  const costResolved =
    unitCost !== null &&
    unitCost !== undefined &&
    Number.isFinite(unitCost) &&
    unitCost >= 0;

  let variancePercent: number | null;
  if (Math.abs(expectedQty) <= RECONCILIATION_QTY_TOLERANCE) {
    variancePercent = varianceQty === 0 ? 0 : null;
  } else {
    variancePercent = round2((varianceQty / expectedQty) * 100);
  }

  const financialVariance = costResolved
    ? round2(varianceQty * (unitCost as number))
    : null;

  let status: ReconciliationStatus;
  if (nearlyEqual(varianceQty, 0)) {
    status = RECONCILIATION_STATUS.MATCHED;
  } else if (varianceQty < 0) {
    status = RECONCILIATION_STATUS.SHORTAGE;
  } else {
    status = RECONCILIATION_STATUS.SURPLUS;
  }

  return {
    varianceQty,
    variancePercent,
    financialVariance,
    status,
    costResolved,
  };
}

async function findPreviousSubmittedTake(
  outletId: string,
  area: string,
  before: Date,
) {
  return prisma.stockTake.findFirst({
    where: {
      outletId,
      area,
      status: STOCK_TAKE_STATUS.SUBMITTED,
      submittedAt: { lt: before },
    },
    orderBy: { submittedAt: "desc" },
  });
}

/**
 * Build theoretical stock for one item from the prior finalized count +
 * signed stock movements. OutletStock remains the authoritative recorded qty.
 */
export async function calculateExpectedStock(options: {
  outletId: string;
  itemId: string;
  area?: string | null;
  asOf?: Date | null;
  stockTakeCreatedAt?: Date | null;
}): Promise<ExpectedStockResult> {
  const asOf = options.asOf ?? new Date();
  const item = await prisma.inventoryItem.findUnique({
    where: { id: options.itemId },
    select: {
      id: true,
      unit: true,
      referencePrice: true,
      isActive: true,
    },
  });
  if (!item) throw new Error("Product not found.");

  const stock = await prisma.outletStock.findUnique({
    where: {
      outletId_itemId: {
        outletId: options.outletId,
        itemId: options.itemId,
      },
    },
  });
  const recordedQty = roundStockQty(stock?.quantity ?? 0);
  const unitCost =
    stock?.unitPrice && stock.unitPrice > 0
      ? stock.unitPrice
      : item.referencePrice > 0
        ? item.referencePrice
        : null;

  const area = options.area ?? null;
  const previous = area
    ? await findPreviousSubmittedTake(options.outletId, area, asOf)
    : await prisma.stockTake.findFirst({
        where: {
          outletId: options.outletId,
          status: STOCK_TAKE_STATUS.SUBMITTED,
          submittedAt: { lt: asOf },
        },
        orderBy: { submittedAt: "desc" },
      });

  let openingQty: number | null = null;
  let openingSource: OpeningSource = OPENING_SOURCE.UNAVAILABLE;
  let periodFrom: Date | null = null;
  let previousStockTakeReference: string | null = null;

  if (previous?.submittedAt) {
    const priorLine = await prisma.stockTakeLine.findUnique({
      where: {
        stockTakeId_itemId: {
          stockTakeId: previous.id,
          itemId: options.itemId,
        },
      },
      select: {
        adjustedQty: true,
        countedQty: true,
      },
    });
    if (priorLine) {
      openingQty = roundStockQty(
        priorLine.adjustedQty ?? priorLine.countedQty,
      );
      openingSource = OPENING_SOURCE.PREVIOUS_STOCK_TAKE;
      periodFrom = previous.submittedAt;
      previousStockTakeReference = previous.reference;
    } else {
      // Item was not on the prior take — use recorded baseline, history incomplete.
      openingQty = recordedQty;
      openingSource = OPENING_SOURCE.RECORDED_BASELINE;
      periodFrom = previous.submittedAt;
      previousStockTakeReference = previous.reference;
    }
  } else {
    openingQty = recordedQty;
    openingSource = OPENING_SOURCE.RECORDED_BASELINE;
    periodFrom = null;
  }

  const movementWhere = {
    outletId: options.outletId,
    itemId: options.itemId,
    createdAt: {
      ...(periodFrom ? { gt: periodFrom } : {}),
      lte: asOf,
    },
    // Exclude stock-take adjustments from the *current* open draft window that
    // have not been submitted yet — there should be none. Include historical ones.
  };

  const movements = await prisma.stockMovement.findMany({
    where: movementWhere,
    orderBy: { createdAt: "asc" },
  });

  let deliveries = 0;
  let transferIn = 0;
  let transferOut = 0;
  let wastage = 0;
  let salesConsumption = 0;
  let salesConsumptionReversal = 0;
  let manualAdjustments = 0;
  let stockTakeAdjustments = 0;
  let otherMovements = 0;

  for (const m of movements) {
    const change = m.quantityChange;
    switch (m.movementType) {
      case STOCK_MOVEMENT_TYPE.DELIVERY:
        deliveries += change;
        break;
      case STOCK_MOVEMENT_TYPE.TRANSFER_IN:
        transferIn += change;
        break;
      case STOCK_MOVEMENT_TYPE.TRANSFER_OUT:
        transferOut += change;
        break;
      case STOCK_MOVEMENT_TYPE.WASTAGE:
        wastage += change;
        break;
      case STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION:
        salesConsumption += change;
        break;
      case STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION_REVERSAL:
        salesConsumptionReversal += change;
        break;
      case STOCK_MOVEMENT_TYPE.MANUAL_ADJUSTMENT:
        manualAdjustments += change;
        break;
      case STOCK_MOVEMENT_TYPE.STOCK_TAKE_ADJUSTMENT:
        // Opening already comes from the prior take's counted/adjusted qty.
        // Skip the prior take's own adjustment movement to avoid double counting
        // when periodFrom equals that submit time (we use gt, so usually excluded).
        stockTakeAdjustments += change;
        break;
      default:
        otherMovements += change;
        break;
    }
  }

  // Theoretical from opening + all signed movements after opening.
  // Stock-take adjustments after the prior take are unusual mid-period; include them.
  let theoreticalQty: number | null = null;
  let historyComplete = true;

  if (openingSource === OPENING_SOURCE.PREVIOUS_STOCK_TAKE && openingQty !== null) {
    theoreticalQty = roundStockQty(
      openingQty +
        deliveries +
        transferIn +
        transferOut +
        wastage +
        salesConsumption +
        salesConsumptionReversal +
        manualAdjustments +
        stockTakeAdjustments +
        otherMovements,
    );
  } else if (openingSource === OPENING_SOURCE.RECORDED_BASELINE) {
    // No inventing historical openings — use recorded stock and flag incomplete history.
    theoreticalQty = recordedQty;
    historyComplete = false;
  } else {
    theoreticalQty = recordedQty;
    historyComplete = false;
  }

  const ledgerDiscrepancy =
    theoreticalQty === null
      ? 0
      : roundStockQty(theoreticalQty - recordedQty);

  // If reconstructed theoretical disagrees with OutletStock, flag it.
  if (
    openingSource === OPENING_SOURCE.PREVIOUS_STOCK_TAKE &&
    theoreticalQty !== null &&
    !nearlyEqual(theoreticalQty, recordedQty)
  ) {
    historyComplete = false;
  }

  // Expected for counting = recorded OutletStock (authoritative). Breakdown explains it.
  // When history is complete, theoretical should match recorded; use recorded either way
  // so we never double-apply POS (already in OutletStock).
  const expectedQty = recordedQty;

  const posDetails = await loadPosConsumptionDetails({
    outletId: options.outletId,
    itemId: options.itemId,
    from: periodFrom,
    to: asOf,
  });

  const pendingPosCount = await prisma.posTransaction.count({
    where: {
      outletId: options.outletId,
      status: {
        in: [
          POS_TRANSACTION_STATUS.PENDING,
          POS_TRANSACTION_STATUS.NEEDS_REVIEW,
        ],
      },
      transactionAt: {
        ...(periodFrom ? { gt: periodFrom } : {}),
        lte: asOf,
      },
      OR: [
        { consumptions: { some: { itemId: options.itemId } } },
        {
          lines: {
            some: {
              OR: [{ itemId: options.itemId }, { mappedType: "UNMAPPED" }],
            },
          },
        },
      ],
    },
  });

  const failedPosCount = await prisma.posTransaction.count({
    where: {
      outletId: options.outletId,
      status: POS_TRANSACTION_STATUS.FAILED,
      transactionAt: {
        ...(periodFrom ? { gt: periodFrom } : {}),
        lte: asOf,
      },
    },
  });

  if (pendingPosCount > 0 || failedPosCount > 0) {
    historyComplete = false;
  }

  const breakdown: MovementBreakdown = {
    openingQty,
    openingSource,
    previousStockTakeId: previous?.id ?? null,
    previousStockTakeReference,
    periodFrom: periodFrom?.toISOString() ?? null,
    periodTo: asOf.toISOString(),
    deliveries: roundStockQty(deliveries),
    transferIn: roundStockQty(transferIn),
    transferOut: roundStockQty(transferOut),
    wastage: roundStockQty(wastage),
    salesConsumption: roundStockQty(salesConsumption),
    salesConsumptionReversal: roundStockQty(salesConsumptionReversal),
    manualAdjustments: roundStockQty(manualAdjustments),
    stockTakeAdjustments: roundStockQty(stockTakeAdjustments),
    otherMovements: roundStockQty(otherMovements),
    theoreticalQty,
    recordedQty,
    ledgerDiscrepancy,
    historyComplete,
    pendingPosCount,
    failedPosCount,
    posDetails,
  };

  return {
    itemId: item.id,
    unit: item.unit,
    expectedQty,
    recordedQty,
    unitCost,
    costResolved: unitCost !== null,
    movementCutoffAt: asOf,
    breakdown,
  };
}

async function loadPosConsumptionDetails(options: {
  outletId: string;
  itemId: string;
  from: Date | null;
  to: Date;
}): Promise<PosConsumptionDetail[]> {
  const rows = await prisma.posConsumption.findMany({
    where: {
      itemId: options.itemId,
      transaction: {
        outletId: options.outletId,
        status: POS_TRANSACTION_STATUS.PROCESSED,
        transactionAt: {
          ...(options.from ? { gt: options.from } : {}),
          lte: options.to,
        },
      },
    },
    include: {
      transaction: {
        select: {
          id: true,
          externalId: true,
          sourceProvider: true,
          transactionAt: true,
          lines: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const details: PosConsumptionDetail[] = [];
  for (const row of rows) {
    let contributions: Array<{
      externalProductId?: string;
      productName?: string | null;
      quantitySold?: number;
      convertedQuantity?: number;
      conversionNote?: string;
    }> = [];
    try {
      const parsed = JSON.parse(row.recipeSnapshotJson);
      contributions = Array.isArray(parsed) ? parsed : [];
    } catch {
      contributions = [];
    }

    if (contributions.length === 0) {
      details.push({
        transactionId: row.transaction.id,
        externalId: row.transaction.externalId,
        sourceProvider: row.transaction.sourceProvider,
        transactionAt: row.transaction.transactionAt.toISOString(),
        soldProduct: "POS sale",
        quantitySold: 0,
        ingredientQty: Math.abs(row.quantityChange),
        unit: row.unit,
        conversionNote: null,
      });
      continue;
    }

    for (const c of contributions) {
      details.push({
        transactionId: row.transaction.id,
        externalId: row.transaction.externalId,
        sourceProvider: row.transaction.sourceProvider,
        transactionAt: row.transaction.transactionAt.toISOString(),
        soldProduct:
          c.productName || c.externalProductId || "POS product",
        quantitySold: Number(c.quantitySold ?? 0),
        ingredientQty: Math.abs(Number(c.convertedQuantity ?? 0)),
        unit: row.unit,
        conversionNote: c.conversionNote ?? null,
      });
    }
  }
  return details;
}

export type ReconciliationSnapshot = {
  expectedQty: number;
  movementCutoffAt: Date;
  varianceQty: number;
  unitCostSnapshot: number | null;
  financialVariance: number | null;
  reconciliationStatus: ReconciliationStatus;
  openingQty: number | null;
  openingSource: OpeningSource;
  recordedQtyAtCount: number;
  ledgerDiscrepancy: number;
  breakdownJson: string;
  previousStockTakeId: string | null;
};

/** Compute and serialize the count-time reconciliation snapshot. */
export async function buildCountReconciliationSnapshot(options: {
  outletId: string;
  itemId: string;
  area: string;
  countedQty: number;
}): Promise<ReconciliationSnapshot> {
  const expected = await calculateExpectedStock({
    outletId: options.outletId,
    itemId: options.itemId,
    area: options.area,
    asOf: new Date(),
  });
  const variance = classifyReconciliationVariance(
    options.countedQty,
    expected.expectedQty,
    expected.unitCost,
    { historyComplete: expected.breakdown.historyComplete },
  );

  return {
    expectedQty: expected.expectedQty,
    movementCutoffAt: expected.movementCutoffAt,
    varianceQty: variance.varianceQty,
    unitCostSnapshot: expected.unitCost,
    financialVariance: variance.financialVariance,
    reconciliationStatus: variance.status,
    openingQty: expected.breakdown.openingQty,
    openingSource: expected.breakdown.openingSource,
    recordedQtyAtCount: expected.recordedQty,
    ledgerDiscrepancy: expected.breakdown.ledgerDiscrepancy,
    breakdownJson: JSON.stringify(expected.breakdown),
    previousStockTakeId: expected.breakdown.previousStockTakeId,
  };
}

export function parseBreakdownJson(
  raw: string | null | undefined,
): MovementBreakdown | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as MovementBreakdown)
      : null;
  } catch {
    return null;
  }
}

/** Net signed movement change after a count cutoff (verified intervening activity). */
export async function sumInterveningMovements(options: {
  outletId: string;
  itemId: string;
  after: Date;
  before: Date;
}) {
  const movements = await prisma.stockMovement.findMany({
    where: {
      outletId: options.outletId,
      itemId: options.itemId,
      createdAt: { gt: options.after, lte: options.before },
    },
    select: { quantityChange: true, movementType: true, createdAt: true },
  });
  const net = movements.reduce((sum, m) => sum + m.quantityChange, 0);
  return {
    net: roundStockQty(net),
    count: movements.length,
    movements,
  };
}

/**
 * Target live quantity after submit:
 * current recorded + (physical count − expected at count time).
 */
export function computeAdjustedQuantity(options: {
  countedQty: number;
  expectedQtyAtCount: number;
  recordedQtyAtCount: number;
  currentRecordedQty: number;
  interveningNet: number;
}):
  | { ok: true; adjustedQty: number; interveningChange: number }
  | { ok: false; reason: string } {
  const impliedIntervening = roundStockQty(
    options.currentRecordedQty - options.recordedQtyAtCount,
  );
  if (!nearlyEqual(impliedIntervening, options.interveningNet, 0.02)) {
    return {
      ok: false,
      reason: `Intervening movements cannot be reliably reconstructed (ledger Δ ${formatQty(impliedIntervening)} vs movements ${formatQty(options.interveningNet)}). Recount or review required.`,
    };
  }
  // Preserve count-time variance: apply counted ± verified post-count movements.
  const adjustedQty = roundStockQty(
    options.countedQty + options.interveningNet,
  );
  if (adjustedQty < -RECONCILIATION_QTY_TOLERANCE) {
    return {
      ok: false,
      reason: `Adjustment would create invalid stock (${formatQty(adjustedQty)}). Review required.`,
    };
  }
  return {
    ok: true,
    adjustedQty: adjustedQty < 0 ? 0 : adjustedQty,
    interveningChange: options.interveningNet,
  };
}

export type ReconciliationSummary = {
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

export function summarizeReconciliation(
  lines: Array<{
    counted: boolean;
    status: ReconciliationStatus | null;
    financialVariance: number | null;
  }>,
): ReconciliationSummary {
  const summary: ReconciliationSummary = {
    totalProducts: lines.length,
    counted: 0,
    notCounted: 0,
    matched: 0,
    shortages: 0,
    surpluses: 0,
    requiresReview: 0,
    totalShortageValue: 0,
    totalSurplusValue: 0,
    netFinancialVariance: 0,
    unresolvedCosts: 0,
  };

  for (const line of lines) {
    const status =
      line.status ??
      (line.counted
        ? RECONCILIATION_STATUS.UNRESOLVED
        : RECONCILIATION_STATUS.NOT_COUNTED);

    if (status === RECONCILIATION_STATUS.NOT_COUNTED || !line.counted) {
      summary.notCounted += 1;
      continue;
    }
    summary.counted += 1;

    if (status === RECONCILIATION_STATUS.MATCHED) summary.matched += 1;
    else if (status === RECONCILIATION_STATUS.SHORTAGE) summary.shortages += 1;
    else if (status === RECONCILIATION_STATUS.SURPLUS) summary.surpluses += 1;
    else if (status === RECONCILIATION_STATUS.UNRESOLVED) {
      summary.requiresReview += 1;
    }

    if (line.financialVariance === null) {
      summary.unresolvedCosts += 1;
    } else {
      if (line.financialVariance < 0) {
        summary.totalShortageValue += line.financialVariance;
      } else if (line.financialVariance > 0) {
        summary.totalSurplusValue += line.financialVariance;
      }
      summary.netFinancialVariance += line.financialVariance;
    }
  }

  summary.totalShortageValue = round2(summary.totalShortageValue);
  summary.totalSurplusValue = round2(summary.totalSurplusValue);
  summary.netFinancialVariance = round2(summary.netFinancialVariance);
  return summary;
}

export async function saveInvestigationNote(
  user: ReconciliationActor,
  options: {
    lineId: string;
    reason: string;
    note?: string | null;
  },
) {
  const line = await prisma.stockTakeLine.findUnique({
    where: { id: options.lineId },
    include: { stockTake: true },
  });
  if (!line) return { ok: false as const, error: "Line not found." };
  try {
    assertOutletAccess(user, line.stockTake.outletId);
  } catch {
    return { ok: false as const, error: "You do not have access to that outlet." };
  }

  const reasonRaw = String(options.reason ?? "").trim();
  if (!isReconciliationReason(reasonRaw)) {
    return { ok: false as const, error: "Choose an investigation reason." };
  }
  const reason: ReconciliationReason = reasonRaw;
  const note = String(options.note ?? "").trim() || null;

  await prisma.stockTakeLine.update({
    where: { id: line.id },
    data: {
      investigationReason: reason,
      investigationNote: note,
      investigationById: user.id,
      investigationAt: new Date(),
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      outletId: line.stockTake.outletId,
      action: "STOCK_RECONCILIATION_NOTE",
      detail: `${line.stockTake.reference} · investigation ${reason}${note ? ` · ${note}` : ""}`,
    },
  });

  return { ok: true as const };
}

/** Flag late/backdated POS sales that land after a finalized reconciliation. */
export async function flagLatePosAgainstReconciliations(options: {
  outletId: string;
  itemIds: string[];
  transactionAt: Date;
  externalId: string;
}) {
  const finalized = await prisma.stockTake.findMany({
    where: {
      outletId: options.outletId,
      status: STOCK_TAKE_STATUS.SUBMITTED,
      submittedAt: { not: null, lt: new Date() },
      reconciliationAt: { not: null },
    },
    select: {
      id: true,
      reference: true,
      submittedAt: true,
      reconciliationFrom: true,
      reconciliationAt: true,
    },
  });

  for (const take of finalized) {
    if (!take.reconciliationAt || !take.submittedAt) continue;
    // Sale timestamp falls inside a closed reconciliation window but arrived late.
    const from = take.reconciliationFrom;
    const to = take.reconciliationAt;
    if (from && options.transactionAt > from && options.transactionAt <= to) {
      await prisma.activityLog.create({
        data: {
          outletId: options.outletId,
          action: "POS_LATE_RECONCILIATION_REVIEW",
          detail: `Late/backdated POS ${options.externalId} affects finalized ${take.reference}. Historical reconciliation was not rewritten.`,
        },
      });
    }
  }
}
