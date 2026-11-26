import {
  POS_MAPPING_TARGET,
  POS_PREPARATION_STATUS,
  POS_REVIEW_CODE,
  POS_SOURCE_PROVIDER,
  POS_TRANSACTION_STATUS,
  POS_TRANSACTION_TYPE,
  ROLES,
  STOCK_MOVEMENT_REFERENCE,
  STOCK_MOVEMENT_TYPE,
  type PosPreparationStatus,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatQty } from "@/lib/format";
import type { PosSalesActor } from "@/lib/pos-sales";
import { createStockMovement } from "@/lib/stock-movements";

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

export type ProcessVoidRefundInput = {
  outletId: string;
  externalId: string;
  sourceProvider: string;
  transactionType: "VOID" | "REFUND";
  transactionAt: Date;
  originalExternalId?: string | null;
  originalTransactionId?: string | null;
  preparationStatus?: PosPreparationStatus;
  /**
   * For REFUND of ITEM (direct product): confirm physical return suitable for resale.
   * Dish/recipe ingredients are never auto-restored on refund.
   */
  confirmPhysicalReturn?: boolean;
  /** Fraction of original quantities to reverse (0–1). Defaults to 1. */
  reversalFraction?: number;
  note?: string | null;
  importBatchId?: string | null;
  rawPayloadJson?: string | null;
  contentHash?: string | null;
  lines?: Array<{
    externalProductId: string;
    productName?: string | null;
    quantitySold: number;
    externalLineId?: string | null;
  }>;
};

export type ProcessVoidRefundResult =
  | {
      ok: true;
      transactionId: string;
      status: string;
      reversed: boolean;
      alreadyProcessed?: boolean;
    }
  | {
      ok: false;
      error: string;
      status?: string;
      transactionId?: string;
      reviewCode?: string;
      reviewReason?: string;
    };

/**
 * Remaining reversible quantity per original consumption
 * (original abs change minus prior reversals).
 */
export async function remainingReversibleQty(
  originalConsumptionId: string,
): Promise<number> {
  const original = await prisma.posConsumption.findUnique({
    where: { id: originalConsumptionId },
    select: { quantityChange: true },
  });
  if (!original) return 0;
  const prior = await prisma.posConsumptionReversal.aggregate({
    where: { originalConsumptionId },
    _sum: { quantityRestored: true },
  });
  const consumed = Math.abs(original.quantityChange);
  const restored = prior._sum.quantityRestored ?? 0;
  return round6(Math.max(0, consumed - restored));
}

/**
 * Process VOID or REFUND with preparation-aware inventory treatment.
 * Never guesses preparation status; never auto-restores dish ingredients on refund.
 */
export async function processVoidOrRefund(
  user: PosSalesActor,
  input: ProcessVoidRefundInput,
): Promise<ProcessVoidRefundResult> {
  const outletId = String(input.outletId ?? "").trim();
  const externalId = String(input.externalId ?? "").trim();
  const sourceProvider = String(input.sourceProvider ?? "").trim();
  const transactionType = input.transactionType;

  if (!outletId || !externalId || !sourceProvider) {
    return { ok: false, error: "Outlet, external id, and provider are required." };
  }
  try {
    assertOutletAccess(user, outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (
    transactionType !== POS_TRANSACTION_TYPE.VOID &&
    transactionType !== POS_TRANSACTION_TYPE.REFUND
  ) {
    return {
      ok: false,
      error: "Only VOID or REFUND can be processed here.",
      status: POS_TRANSACTION_STATUS.FAILED,
      reviewCode: POS_REVIEW_CODE.UNSUPPORTED_TYPE,
    };
  }

  const existing = await prisma.posTransaction.findUnique({
    where: {
      sourceProvider_outletId_externalId: {
        sourceProvider,
        outletId,
        externalId,
      },
    },
  });
  if (existing?.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return {
      ok: true,
      transactionId: existing.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      reversed: (await prisma.posConsumptionReversal.count({
        where: { reversingTransactionId: existing.id },
      })) > 0,
      alreadyProcessed: true,
    };
  }
  if (
    existing?.contentHash &&
    input.contentHash &&
    existing.contentHash !== input.contentHash &&
    existing.status === POS_TRANSACTION_STATUS.PROCESSED
  ) {
    // handled above
  }
  if (
    existing?.contentHash &&
    input.contentHash &&
    existing.contentHash !== input.contentHash
  ) {
    const conflict = await prisma.posTransaction.update({
      where: { id: existing.id },
      data: {
        status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
        reviewCode: POS_REVIEW_CODE.CONFLICTING_ID,
        reviewReason:
          "External transaction id re-imported with conflicting content.",
      },
    });
    return {
      ok: false,
      error: "Conflicting content for existing external transaction id.",
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      transactionId: conflict.id,
      reviewCode: POS_REVIEW_CODE.CONFLICTING_ID,
      reviewReason: conflict.reviewReason ?? undefined,
    };
  }

  // Resolve original sale.
  let original = null as Awaited<
    ReturnType<typeof prisma.posTransaction.findFirst>
  >;
  if (input.originalTransactionId) {
    original = await prisma.posTransaction.findFirst({
      where: { id: input.originalTransactionId, outletId },
      include: {
        consumptions: true,
        lines: true,
      },
    });
  } else if (input.originalExternalId) {
    original = await prisma.posTransaction.findFirst({
      where: {
        outletId,
        externalId: input.originalExternalId,
        sourceProvider,
        transactionType: POS_TRANSACTION_TYPE.SALE,
      },
      include: {
        consumptions: true,
        lines: true,
      },
    });
  }

  if (!original) {
    const saved = await upsertReviewTxn(user, {
      outletId,
      externalId,
      sourceProvider,
      transactionType,
      transactionAt: input.transactionAt,
      originalExternalId: input.originalExternalId ?? null,
      importBatchId: input.importBatchId,
      rawPayloadJson: input.rawPayloadJson,
      contentHash: input.contentHash,
      note: input.note,
      lines: input.lines,
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      reviewCode: POS_REVIEW_CODE.MISSING_ORIGINAL,
      reviewReason:
        "Original sale transaction was not found. Link the original before applying inventory treatment.",
    });
    return {
      ok: false,
      error: "Missing original transaction.",
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      transactionId: saved.id,
      reviewCode: POS_REVIEW_CODE.MISSING_ORIGINAL,
      reviewReason: saved.reviewReason ?? undefined,
    };
  }

  const prep =
    input.preparationStatus ??
    (transactionType === POS_TRANSACTION_TYPE.VOID
      ? POS_PREPARATION_STATUS.UNKNOWN
      : POS_PREPARATION_STATUS.AFTER_PREP);

  const hasConsumption =
    (original as { consumptions?: unknown[] }).consumptions?.length ?? 0;

  // VOID before prep, no consumption yet: record cancellation, no inventory change.
  if (
    transactionType === POS_TRANSACTION_TYPE.VOID &&
    prep === POS_PREPARATION_STATUS.BEFORE_PREP &&
    !hasConsumption
  ) {
    const saved = await finalizeVoidRefund(user, {
      ...input,
      outletId,
      originalId: original.id,
      reverseInventory: false,
      preparationStatus: prep,
    });
    return {
      ok: true,
      transactionId: saved.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      reversed: false,
    };
  }

  // VOID after prep: keep deductions, record cancellation only.
  if (
    transactionType === POS_TRANSACTION_TYPE.VOID &&
    prep === POS_PREPARATION_STATUS.AFTER_PREP
  ) {
    const saved = await finalizeVoidRefund(user, {
      ...input,
      outletId,
      originalId: original.id,
      reverseInventory: false,
      preparationStatus: prep,
    });
    return {
      ok: true,
      transactionId: saved.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      reversed: false,
    };
  }

  // Unknown prep on VOID: require review.
  if (
    transactionType === POS_TRANSACTION_TYPE.VOID &&
    prep === POS_PREPARATION_STATUS.UNKNOWN
  ) {
    const saved = await upsertReviewTxn(user, {
      outletId,
      externalId,
      sourceProvider,
      transactionType,
      transactionAt: input.transactionAt,
      originalExternalId: input.originalExternalId ?? original.externalId,
      originalTransactionId: original.id,
      importBatchId: input.importBatchId,
      rawPayloadJson: input.rawPayloadJson,
      contentHash: input.contentHash,
      note: input.note,
      lines: input.lines,
      preparationStatus: prep,
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      reviewCode: POS_REVIEW_CODE.UNKNOWN_PREP,
      reviewReason:
        "Preparation status is unknown. Confirm whether inventory should be restored.",
    });
    return {
      ok: false,
      error: "Unknown preparation status — review required.",
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      transactionId: saved.id,
      reviewCode: POS_REVIEW_CODE.UNKNOWN_PREP,
      reviewReason: saved.reviewReason ?? undefined,
    };
  }

  // VOID before prep but inventory already deducted → verified reversal.
  if (
    transactionType === POS_TRANSACTION_TYPE.VOID &&
    prep === POS_PREPARATION_STATUS.BEFORE_PREP &&
    hasConsumption
  ) {
    return applyHistoricalReversal(user, {
      ...input,
      outletId,
      originalId: original.id,
      preparationStatus: prep,
      reason: "Void before preparation — verified consumption reversal",
      allowDishReversal: true,
      allowItemReversal: true,
    });
  }

  // REFUND: financial only by default. Dish ingredients stay deducted.
  // Direct ITEM physical return only when explicitly confirmed.
  if (transactionType === POS_TRANSACTION_TYPE.REFUND) {
    if (!input.confirmPhysicalReturn) {
      const saved = await finalizeVoidRefund(user, {
        ...input,
        outletId,
        originalId: original.id,
        reverseInventory: false,
        preparationStatus: POS_PREPARATION_STATUS.AFTER_PREP,
      });
      return {
        ok: true,
        transactionId: saved.id,
        status: POS_TRANSACTION_STATUS.PROCESSED,
        reversed: false,
      };
    }
    // Physical return: reverse ITEM lines only (not dish recipes).
    return applyHistoricalReversal(user, {
      ...input,
      outletId,
      originalId: original.id,
      preparationStatus: POS_PREPARATION_STATUS.AFTER_PREP,
      reason: "Verified physical return suitable for resale",
      allowDishReversal: false,
      allowItemReversal: true,
    });
  }

  return {
    ok: false,
    error: "Unable to determine inventory treatment.",
    status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
    reviewCode: POS_REVIEW_CODE.OTHER,
  };
}

async function upsertReviewTxn(
  user: PosSalesActor,
  data: {
    outletId: string;
    externalId: string;
    sourceProvider: string;
    transactionType: string;
    transactionAt: Date;
    originalExternalId?: string | null;
    originalTransactionId?: string | null;
    importBatchId?: string | null;
    rawPayloadJson?: string | null;
    contentHash?: string | null;
    note?: string | null;
    lines?: ProcessVoidRefundInput["lines"];
    preparationStatus?: string;
    status: string;
    reviewCode: string;
    reviewReason: string;
  },
) {
  const existing = await prisma.posTransaction.findUnique({
    where: {
      sourceProvider_outletId_externalId: {
        sourceProvider: data.sourceProvider,
        outletId: data.outletId,
        externalId: data.externalId,
      },
    },
  });
  if (existing?.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return existing;
  }
  if (existing) {
    await prisma.posTransactionLine.deleteMany({
      where: { transactionId: existing.id },
    });
    return prisma.posTransaction.update({
      where: { id: existing.id },
      data: {
        transactionType: data.transactionType,
        status: data.status,
        reviewCode: data.reviewCode,
        reviewReason: data.reviewReason,
        preparationStatus:
          data.preparationStatus ?? POS_PREPARATION_STATUS.UNKNOWN,
        originalExternalId: data.originalExternalId ?? null,
        originalTransactionId: data.originalTransactionId ?? null,
        importBatchId: data.importBatchId ?? null,
        rawPayloadJson: data.rawPayloadJson ?? null,
        contentHash: data.contentHash ?? null,
        note: data.note ?? null,
        transactionAt: data.transactionAt,
        lines: {
          create: (data.lines ?? []).map((l) => ({
            externalProductId: l.externalProductId,
            externalLineId: l.externalLineId ?? null,
            productName: l.productName ?? null,
            quantitySold: l.quantitySold,
          })),
        },
      },
    });
  }
  return prisma.posTransaction.create({
    data: {
      externalId: data.externalId,
      sourceProvider: data.sourceProvider,
      outletId: data.outletId,
      transactionType: data.transactionType,
      status: data.status,
      reviewCode: data.reviewCode,
      reviewReason: data.reviewReason,
      preparationStatus:
        data.preparationStatus ?? POS_PREPARATION_STATUS.UNKNOWN,
      originalExternalId: data.originalExternalId ?? null,
      originalTransactionId: data.originalTransactionId ?? null,
      importBatchId: data.importBatchId ?? null,
      rawPayloadJson: data.rawPayloadJson ?? null,
      contentHash: data.contentHash ?? null,
      note: data.note ?? null,
      transactionAt: data.transactionAt,
      createdById: user.id,
      lines: {
        create: (data.lines ?? []).map((l) => ({
          externalProductId: l.externalProductId,
          externalLineId: l.externalLineId ?? null,
          productName: l.productName ?? null,
          quantitySold: l.quantitySold,
        })),
      },
    },
  });
}

async function finalizeVoidRefund(
  user: PosSalesActor,
  data: ProcessVoidRefundInput & {
    outletId: string;
    originalId: string;
    reverseInventory: false;
    preparationStatus: string;
  },
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.posTransaction.findUnique({
      where: {
        sourceProvider_outletId_externalId: {
          sourceProvider: data.sourceProvider,
          outletId: data.outletId,
          externalId: data.externalId,
        },
      },
    });
    if (existing?.status === POS_TRANSACTION_STATUS.PROCESSED) {
      return existing;
    }
    if (existing) {
      await tx.posTransactionLine.deleteMany({
        where: { transactionId: existing.id },
      });
      return tx.posTransaction.update({
        where: { id: existing.id },
        data: {
          transactionType: data.transactionType,
          status: POS_TRANSACTION_STATUS.PROCESSED,
          processedAt: new Date(),
          reviewCode: null,
          reviewReason: null,
          preparationStatus: data.preparationStatus,
          originalTransactionId: data.originalId,
          originalExternalId: data.originalExternalId ?? null,
          importBatchId: data.importBatchId ?? null,
          rawPayloadJson: data.rawPayloadJson ?? null,
          contentHash: data.contentHash ?? null,
          note: data.note ?? null,
          transactionAt: data.transactionAt,
          lines: {
            create: (data.lines ?? []).map((l) => ({
              externalProductId: l.externalProductId,
              externalLineId: l.externalLineId ?? null,
              productName: l.productName ?? null,
              quantitySold: l.quantitySold,
            })),
          },
        },
      });
    }
    return tx.posTransaction.create({
      data: {
        externalId: data.externalId,
        sourceProvider: data.sourceProvider,
        outletId: data.outletId,
        transactionType: data.transactionType,
        status: POS_TRANSACTION_STATUS.PROCESSED,
        processedAt: new Date(),
        preparationStatus: data.preparationStatus,
        originalTransactionId: data.originalId,
        originalExternalId: data.originalExternalId ?? null,
        importBatchId: data.importBatchId ?? null,
        rawPayloadJson: data.rawPayloadJson ?? null,
        contentHash: data.contentHash ?? null,
        note: data.note ?? null,
        transactionAt: data.transactionAt,
        createdById: user.id,
        lines: {
          create: (data.lines ?? []).map((l) => ({
            externalProductId: l.externalProductId,
            externalLineId: l.externalLineId ?? null,
            productName: l.productName ?? null,
            quantitySold: l.quantitySold,
          })),
        },
      },
    });
  });
}

async function applyHistoricalReversal(
  user: PosSalesActor,
  data: ProcessVoidRefundInput & {
    outletId: string;
    originalId: string;
    preparationStatus: string;
    reason: string;
    allowDishReversal: boolean;
    allowItemReversal: boolean;
  },
): Promise<ProcessVoidRefundResult> {
  const fraction = Math.min(
    1,
    Math.max(0, data.reversalFraction ?? 1),
  );
  if (fraction <= 0) {
    return { ok: false, error: "Reversal fraction must be greater than zero." };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.posTransaction.findUnique({
        where: {
          sourceProvider_outletId_externalId: {
            sourceProvider: data.sourceProvider,
            outletId: data.outletId,
            externalId: data.externalId,
          },
        },
      });
      if (existing?.status === POS_TRANSACTION_STATUS.PROCESSED) {
        const revCount = await tx.posConsumptionReversal.count({
          where: { reversingTransactionId: existing.id },
        });
        return {
          kind: "already" as const,
          id: existing.id,
          reversed: revCount > 0,
        };
      }

      const original = await tx.posTransaction.findUnique({
        where: { id: data.originalId },
        include: {
          consumptions: {
            include: { item: true, reversals: true },
          },
          lines: true,
        },
      });
      if (!original) {
        throw new Error("Original transaction missing.");
      }

      // Determine which consumptions are eligible (dish vs item).
      const eligibleItemIds = new Set<string>();
      for (const line of original.lines) {
        if (line.mappedType === POS_MAPPING_TARGET.DISH && data.allowDishReversal) {
          // all dish ingredient consumptions allowed via allowDishReversal
        }
        if (line.mappedType === POS_MAPPING_TARGET.ITEM && line.itemId) {
          if (data.allowItemReversal) eligibleItemIds.add(line.itemId);
        }
      }

      let reversing =
        existing ??
        (await tx.posTransaction.create({
          data: {
            externalId: data.externalId,
            sourceProvider: data.sourceProvider,
            outletId: data.outletId,
            transactionType: data.transactionType,
            status: POS_TRANSACTION_STATUS.PENDING,
            preparationStatus: data.preparationStatus,
            originalTransactionId: data.originalId,
            originalExternalId: data.originalExternalId ?? original.externalId,
            importBatchId: data.importBatchId ?? null,
            rawPayloadJson: data.rawPayloadJson ?? null,
            contentHash: data.contentHash ?? null,
            note: data.note ?? null,
            transactionAt: data.transactionAt,
            createdById: user.id,
          },
        }));

      if (existing) {
        reversing = await tx.posTransaction.update({
          where: { id: existing.id },
          data: {
            status: POS_TRANSACTION_STATUS.PENDING,
            preparationStatus: data.preparationStatus,
            originalTransactionId: data.originalId,
            reviewCode: null,
            reviewReason: null,
          },
        });
      }

      let anyReversed = false;
      for (const consumption of original.consumptions) {
        const isDirectItem = eligibleItemIds.has(consumption.itemId);
        const isDishIngredient =
          data.allowDishReversal && !eligibleItemIds.has(consumption.itemId);
        // When allowDishReversal: reverse all consumptions from original.
        // When only item: reverse only item lines.
        if (data.allowDishReversal) {
          // all
        } else if (data.allowItemReversal && isDirectItem) {
          // ok
        } else if (!data.allowDishReversal && !isDirectItem) {
          continue;
        } else if (!isDishIngredient && !isDirectItem) {
          continue;
        }

        if (!data.allowDishReversal && !isDirectItem) continue;

        const priorRestored = consumption.reversals.reduce(
          (s, r) => s + r.quantityRestored,
          0,
        );
        const maxRestorable = Math.abs(consumption.quantityChange) - priorRestored;
        if (maxRestorable <= 1e-9) {
          continue;
        }
        const restoreQty = round6(Math.min(maxRestorable, maxRestorable * fraction === maxRestorable ? maxRestorable : maxRestorable * fraction));
        // For full fraction use exact remaining * fraction
        const target = round6(Math.abs(consumption.quantityChange) * fraction - priorRestored);
        const qty = round6(Math.min(maxRestorable, Math.max(0, target > 0 ? target : maxRestorable * fraction)));
        if (qty <= 0) continue;

        // Prevent excessive: clamp to remaining
        if (qty > maxRestorable + 1e-9) {
          throw new Error(
            `Excessive reversal for ${consumption.item.name}: requested ${formatQty(qty)}, remaining ${formatQty(maxRestorable)}.`,
          );
        }

        const stock = await tx.outletStock.findUnique({
          where: {
            outletId_itemId: {
              outletId: data.outletId,
              itemId: consumption.itemId,
            },
          },
        });
        const before = stock?.quantity ?? 0;
        if (!stock) {
          await tx.outletStock.create({
            data: {
              outletId: data.outletId,
              itemId: consumption.itemId,
              quantity: round2(qty),
            },
          });
        } else {
          await tx.outletStock.update({
            where: { id: stock.id },
            data: { quantity: { increment: round2(qty) } },
          });
        }
        const after = round2(before + qty);

        await createStockMovement(tx, {
          outletId: data.outletId,
          itemId: consumption.itemId,
          movementType: STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION_REVERSAL,
          quantityChange: round2(qty),
          unit: consumption.unit,
          quantityBefore: round2(before),
          quantityAfter: after,
          performedById: user.id,
          referenceType: STOCK_MOVEMENT_REFERENCE.POS_TRANSACTION,
          referenceId: reversing.id,
          note: `${data.reason} · original ${original.externalId} · historical snapshot`,
        });

        await tx.posConsumptionReversal.create({
          data: {
            reversingTransactionId: reversing.id,
            originalConsumptionId: consumption.id,
            itemId: consumption.itemId,
            quantityRestored: qty,
            unit: consumption.unit,
            quantityBefore: round2(before),
            quantityAfter: after,
            recipeSnapshotJson: consumption.recipeSnapshotJson,
            reason: data.reason,
            performedById: user.id,
          },
        });
        anyReversed = true;
      }

      // Duplicate reversal of same void/refund already handled by PROCESSED check.
      await tx.posTransaction.update({
        where: { id: reversing.id },
        data: {
          status: POS_TRANSACTION_STATUS.PROCESSED,
          processedAt: new Date(),
          reviewCode: null,
          reviewReason: null,
        },
      });

      await tx.activityLog.create({
        data: {
          userId: user.id,
          outletId: data.outletId,
          action: "POS_CONSUMPTION_REVERSED",
          detail: `${data.transactionType} ${data.externalId} · ${data.reason}`,
        },
      });

      return {
        kind: "done" as const,
        id: reversing.id,
        reversed: anyReversed,
      };
    });

    if (result.kind === "already") {
      return {
        ok: true,
        transactionId: result.id,
        status: POS_TRANSACTION_STATUS.PROCESSED,
        reversed: result.reversed,
        alreadyProcessed: true,
      };
    }
    return {
      ok: true,
      transactionId: result.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      reversed: result.reversed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Reversal failed.";
    return {
      ok: false,
      error: message,
      status: POS_TRANSACTION_STATUS.FAILED,
      reviewCode: POS_REVIEW_CODE.OTHER,
      reviewReason: message,
    };
  }
}

/**
 * Confirm inventory treatment for a VOID stuck in UNKNOWN_PREP review.
 */
export async function confirmVoidInventoryTreatment(
  user: PosSalesActor,
  input: {
    transactionId: string;
    preparationStatus: "BEFORE_PREP" | "AFTER_PREP";
    confirmPhysicalReturn?: boolean;
  },
): Promise<ProcessVoidRefundResult> {
  const txn = await prisma.posTransaction.findUnique({
    where: { id: input.transactionId },
  });
  if (!txn) return { ok: false, error: "Transaction not found." };
  try {
    assertOutletAccess(user, txn.outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (txn.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return {
      ok: true,
      transactionId: txn.id,
      status: POS_TRANSACTION_STATUS.PROCESSED,
      reversed: false,
      alreadyProcessed: true,
    };
  }
  if (
    txn.transactionType !== POS_TRANSACTION_TYPE.VOID &&
    txn.transactionType !== POS_TRANSACTION_TYPE.REFUND
  ) {
    return { ok: false, error: "Only void/refund transactions can confirm treatment." };
  }

  return processVoidOrRefund(user, {
    outletId: txn.outletId,
    externalId: txn.externalId,
    sourceProvider: txn.sourceProvider,
    transactionType: txn.transactionType as "VOID" | "REFUND",
    transactionAt: txn.transactionAt,
    originalExternalId: txn.originalExternalId,
    originalTransactionId: txn.originalTransactionId,
    preparationStatus: input.preparationStatus,
    confirmPhysicalReturn: input.confirmPhysicalReturn,
    importBatchId: txn.importBatchId,
    rawPayloadJson: txn.rawPayloadJson,
    contentHash: txn.contentHash,
    note: txn.note,
  });
}

export { POS_SOURCE_PROVIDER };
