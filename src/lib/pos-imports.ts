import {
  POS_CSV_MAX_BYTES,
  POS_CSV_MAX_ROWS,
  POS_IMPORT_STATUS,
  POS_PREPARATION_STATUS,
  POS_REVIEW_CODE,
  POS_REVIEW_RESOLUTION,
  POS_SOURCE_PROVIDER,
  POS_TRANSACTION_STATUS,
  POS_TRANSACTION_TYPE,
  ROLES,
  type PosImportStatus,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import {
  DEFAULT_POS_CSV_COLUMN_MAP,
  contentHashForTransaction,
  fingerprintCsv,
  validateAndMapCsv,
  type PosCsvColumnMap,
  type PosCsvParsedLine,
} from "@/lib/pos-csv";
import {
  processPosTransaction,
  previewPosSale,
  type PosSalesActor,
} from "@/lib/pos-sales";
import { processVoidOrRefund } from "@/lib/pos-reversals";

function isSuperAdmin(user: PosSalesActor) {
  return user.role === ROLES.SUPER_ADMIN;
}

function assertOutletAccess(user: PosSalesActor, outletId: string) {
  if (isSuperAdmin(user)) return;
  if (user.outletId !== outletId) {
    throw new Error("You do not have access to this outlet.");
  }
}

export type ImportPreviewGroup = {
  externalId: string;
  transactionType: string;
  transactionAt: string;
  originalExternalId: string | null;
  contentHash: string;
  lines: Array<{
    rowNumber: number;
    externalProductId: string;
    externalLineId: string | null;
    productName: string | null;
    quantitySold: number;
    unitSellingPrice: number | null;
    currency: string | null;
  }>;
  mappingStatus: "MAPPED" | "PARTIAL" | "UNMAPPED";
  unmappedProductIds: string[];
  consumptionPreview: Awaited<ReturnType<typeof previewPosSale>> | null;
};

export type CreateImportPreviewResult =
  | {
      ok: true;
      batchId: string;
      status: PosImportStatus;
      fingerprint: string;
      transactionCount: number;
      groups: ImportPreviewGroup[];
      warnings: string[];
      duplicateFileBatchId: string | null;
    }
  | { ok: false; error: string };

/**
 * Parse CSV, create DRAFT/READY import batch. Does not modify inventory.
 */
export async function createImportPreview(
  user: PosSalesActor,
  input: {
    outletId: string;
    sourceProvider?: string;
    filename: string;
    csvText: string;
    columnMap?: PosCsvColumnMap;
  },
): Promise<CreateImportPreviewResult> {
  const outletId = String(input.outletId ?? "").trim();
  const filename = String(input.filename ?? "").trim() || "upload.csv";
  const sourceProvider = String(
    input.sourceProvider ?? POS_SOURCE_PROVIDER.CSV,
  ).trim();

  if (!outletId) return { ok: false, error: "Choose an outlet." };
  try {
    assertOutletAccess(user, outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }

  if (sourceProvider !== POS_SOURCE_PROVIDER.CSV) {
    return {
      ok: false,
      error:
        "Only the generic CSV provider is enabled. Native Lightspeed/Square/Toast exports are not claimed compatible.",
    };
  }

  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { id: true, isActive: true, isDemo: true, name: true },
  });
  if (!outlet?.isActive) {
    return { ok: false, error: "That outlet no longer exists." };
  }

  const columnMap = input.columnMap ?? DEFAULT_POS_CSV_COLUMN_MAP;
  const parsed = validateAndMapCsv(input.csvText, columnMap, {
    maxBytes: POS_CSV_MAX_BYTES,
    maxRows: POS_CSV_MAX_ROWS,
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const fingerprint = fingerprintCsv(input.csvText);
  const priorSameFile = await prisma.posImportBatch.findFirst({
    where: {
      outletId,
      sourceProvider,
      fileFingerprint: fingerprint,
      status: {
        in: [
          POS_IMPORT_STATUS.COMPLETED,
          POS_IMPORT_STATUS.COMPLETED_WITH_ISSUES,
          POS_IMPORT_STATUS.PROCESSING,
        ],
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Group lines by transaction id + type.
  const groupMap = new Map<string, PosCsvParsedLine[]>();
  for (const line of parsed.lines) {
    const key = `${line.transactionType}::${line.transactionId}`;
    const list = groupMap.get(key) ?? [];
    list.push(line);
    groupMap.set(key, list);
  }

  const productIds = [...new Set(parsed.lines.map((l) => l.productId))];
  const mappings = await prisma.posProductMapping.findMany({
    where: {
      outletId,
      sourceProvider,
      externalProductId: { in: productIds },
      isActive: true,
    },
  });
  const mappedIds = new Set(mappings.map((m) => m.externalProductId));

  const groups: ImportPreviewGroup[] = [];
  for (const [, lines] of groupMap) {
    const first = lines[0];
    const unmapped = [
      ...new Set(
        lines
          .map((l) => l.productId)
          .filter((id) => !mappedIds.has(id)),
      ),
    ];
    const mappingStatus =
      unmapped.length === 0
        ? "MAPPED"
        : unmapped.length === lines.length
          ? "UNMAPPED"
          : "PARTIAL";

    const contentHash = contentHashForTransaction({
      transactionId: first.transactionId,
      transactionType: first.transactionType,
      transactionAt: first.transactionAt.toISOString(),
      lines: lines.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        lineId: l.transactionLineId,
      })),
    });

    let consumptionPreview: ImportPreviewGroup["consumptionPreview"] = null;
    if (
      first.transactionType === POS_TRANSACTION_TYPE.SALE &&
      unmapped.length === 0
    ) {
      consumptionPreview = await previewPosSale(user, {
        outletId,
        externalId: first.transactionId,
        sourceProvider,
        transactionAt: first.transactionAt,
        lines: lines.map((l) => ({
          externalProductId: l.productId,
          productName: l.productName,
          quantitySold: l.quantity,
        })),
      });
    }

    groups.push({
      externalId: first.transactionId,
      transactionType: first.transactionType,
      transactionAt: first.transactionAt.toISOString(),
      originalExternalId: first.originalTransactionReference,
      contentHash,
      lines: lines.map((l) => ({
        rowNumber: l.rowNumber,
        externalProductId: l.productId,
        externalLineId: l.transactionLineId,
        productName: l.productName,
        quantitySold: l.quantity,
        unitSellingPrice: l.unitSellingPrice,
        currency: l.currency,
      })),
      mappingStatus,
      unmappedProductIds: unmapped,
      consumptionPreview,
    });
  }

  const batch = await prisma.posImportBatch.create({
    data: {
      outletId,
      sourceProvider,
      status: POS_IMPORT_STATUS.READY,
      originalFilename: filename,
      fileFingerprint: fingerprint,
      columnMapJson: JSON.stringify(columnMap),
      previewJson: JSON.stringify({
        groups,
        warnings: parsed.warnings,
      }),
      rowCount: parsed.lines.length,
      transactionCount: groups.length,
      uploadedById: user.id,
    },
  });

  return {
    ok: true,
    batchId: batch.id,
    status: POS_IMPORT_STATUS.READY,
    fingerprint,
    transactionCount: groups.length,
    groups,
    warnings: parsed.warnings,
    duplicateFileBatchId: priorSameFile?.id ?? null,
  };
}

export type ProcessImportBatchResult =
  | {
      ok: true;
      batchId: string;
      status: PosImportStatus;
      processedCount: number;
      duplicateCount: number;
      reviewCount: number;
      failedCount: number;
    }
  | { ok: false; error: string };

/**
 * Confirm and process each transaction atomically.
 * Successful sales complete even if siblings need review.
 */
export async function processImportBatch(
  user: PosSalesActor,
  batchId: string,
  options?: {
    /** Default VOID preparation when not specified per txn. */
    defaultVoidPreparation?: "BEFORE_PREP" | "AFTER_PREP" | "UNKNOWN";
  },
): Promise<ProcessImportBatchResult> {
  const batch = await prisma.posImportBatch.findUnique({
    where: { id: batchId },
  });
  if (!batch) return { ok: false, error: "Import batch not found." };
  try {
    assertOutletAccess(user, batch.outletId);
  } catch {
    return { ok: false, error: "You do not have access to that outlet." };
  }
  if (
    batch.status !== POS_IMPORT_STATUS.READY &&
    batch.status !== POS_IMPORT_STATUS.DRAFT
  ) {
    if (
      batch.status === POS_IMPORT_STATUS.COMPLETED ||
      batch.status === POS_IMPORT_STATUS.COMPLETED_WITH_ISSUES
    ) {
      return {
        ok: true,
        batchId: batch.id,
        status: batch.status as PosImportStatus,
        processedCount: batch.processedCount,
        duplicateCount: batch.duplicateCount,
        reviewCount: batch.reviewCount,
        failedCount: batch.failedCount,
      };
    }
    return {
      ok: false,
      error: `Import batch is ${batch.status} and cannot be processed.`,
    };
  }

  let preview: { groups: ImportPreviewGroup[]; warnings?: string[] };
  try {
    preview = JSON.parse(batch.previewJson ?? "{}");
  } catch {
    return { ok: false, error: "Import preview data is corrupt." };
  }
  if (!Array.isArray(preview.groups) || preview.groups.length === 0) {
    return { ok: false, error: "Import has no preview transactions." };
  }

  await prisma.posImportBatch.update({
    where: { id: batch.id },
    data: { status: POS_IMPORT_STATUS.PROCESSING },
  });

  let processedCount = 0;
  let duplicateCount = 0;
  let reviewCount = 0;
  let failedCount = 0;

  const voidPrep =
    options?.defaultVoidPreparation ?? POS_PREPARATION_STATUS.UNKNOWN;

  for (const group of preview.groups) {
    try {
      if (group.transactionType === POS_TRANSACTION_TYPE.SALE) {
        const result = await processPosTransaction(user, {
          outletId: batch.outletId,
          externalId: group.externalId,
          sourceProvider: batch.sourceProvider,
          transactionAt: group.transactionAt,
          lines: group.lines.map((l) => ({
            externalProductId: l.externalProductId,
            productName: l.productName,
            quantitySold: l.quantitySold,
          })),
        });

        // Attach batch / hash metadata.
        if (result.transactionId) {
          await prisma.posTransaction.update({
            where: { id: result.transactionId },
            data: {
              importBatchId: batch.id,
              contentHash: group.contentHash,
              transactionType: POS_TRANSACTION_TYPE.SALE,
              rawPayloadJson: JSON.stringify(group),
              ...(result.ok
                ? {}
                : {
                    reviewCode: result.reviewReason
                      ?.toLowerCase()
                      .includes("unmapped")
                      ? POS_REVIEW_CODE.UNMAPPED_PRODUCT
                      : result.reviewReason
                            ?.toLowerCase()
                            .includes("insufficient")
                        ? POS_REVIEW_CODE.INSUFFICIENT_STOCK
                        : POS_REVIEW_CODE.OTHER,
                  }),
            },
          });
        }

        if (result.ok) {
          if (result.alreadyProcessed) duplicateCount += 1;
          else processedCount += 1;
        } else if (result.status === POS_TRANSACTION_STATUS.NEEDS_REVIEW) {
          reviewCount += 1;
        } else {
          failedCount += 1;
        }
        continue;
      }

      if (
        group.transactionType === POS_TRANSACTION_TYPE.VOID ||
        group.transactionType === POS_TRANSACTION_TYPE.REFUND
      ) {
        const result = await processVoidOrRefund(user, {
          outletId: batch.outletId,
          externalId: group.externalId,
          sourceProvider: batch.sourceProvider,
          transactionType: group.transactionType as "VOID" | "REFUND",
          transactionAt: new Date(group.transactionAt),
          originalExternalId: group.originalExternalId,
          preparationStatus:
            group.transactionType === POS_TRANSACTION_TYPE.VOID
              ? (voidPrep as typeof POS_PREPARATION_STATUS.UNKNOWN)
              : POS_PREPARATION_STATUS.AFTER_PREP,
          confirmPhysicalReturn: false,
          importBatchId: batch.id,
          contentHash: group.contentHash,
          rawPayloadJson: JSON.stringify(group),
          lines: group.lines.map((l) => ({
            externalProductId: l.externalProductId,
            productName: l.productName,
            quantitySold: l.quantitySold,
            externalLineId: l.externalLineId,
          })),
        });

        if (result.ok) {
          if (result.alreadyProcessed) duplicateCount += 1;
          else processedCount += 1;
        } else if (result.status === POS_TRANSACTION_STATUS.NEEDS_REVIEW) {
          reviewCount += 1;
        } else {
          failedCount += 1;
        }
        continue;
      }

      // Unsupported type → review txn
      await prisma.posTransaction.create({
        data: {
          externalId: group.externalId,
          sourceProvider: batch.sourceProvider,
          outletId: batch.outletId,
          transactionType: group.transactionType,
          status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
          reviewCode: POS_REVIEW_CODE.UNSUPPORTED_TYPE,
          reviewReason: `Unsupported transaction type: ${group.transactionType}`,
          transactionAt: new Date(group.transactionAt),
          importBatchId: batch.id,
          contentHash: group.contentHash,
          rawPayloadJson: JSON.stringify(group),
          createdById: user.id,
        },
      });
      reviewCount += 1;
    } catch (err) {
      failedCount += 1;
      const message = err instanceof Error ? err.message : "Processing failed.";
      try {
        await prisma.posTransaction.upsert({
          where: {
            sourceProvider_outletId_externalId: {
              sourceProvider: batch.sourceProvider,
              outletId: batch.outletId,
              externalId: group.externalId,
            },
          },
          create: {
            externalId: group.externalId,
            sourceProvider: batch.sourceProvider,
            outletId: batch.outletId,
            transactionType: group.transactionType,
            status: POS_TRANSACTION_STATUS.FAILED,
            reviewReason: message,
            reviewCode: POS_REVIEW_CODE.OTHER,
            transactionAt: new Date(group.transactionAt),
            importBatchId: batch.id,
            contentHash: group.contentHash,
            createdById: user.id,
          },
          update: {
            status: POS_TRANSACTION_STATUS.FAILED,
            reviewReason: message,
            importBatchId: batch.id,
          },
        });
      } catch {
        // ignore persist failure
      }
    }
  }

  const status: PosImportStatus =
    failedCount > 0 && processedCount === 0 && reviewCount === 0
      ? POS_IMPORT_STATUS.FAILED
      : reviewCount > 0 || failedCount > 0
        ? POS_IMPORT_STATUS.COMPLETED_WITH_ISSUES
        : POS_IMPORT_STATUS.COMPLETED;

  await prisma.posImportBatch.update({
    where: { id: batch.id },
    data: {
      status,
      processedCount,
      duplicateCount,
      reviewCount,
      failedCount,
      processedAt: new Date(),
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      outletId: batch.outletId,
      action: "POS_IMPORT_PROCESSED",
      detail: `Batch ${batch.id} · ${status} · processed=${processedCount} dup=${duplicateCount} review=${reviewCount} failed=${failedCount}`,
    },
  });

  return {
    ok: true,
    batchId: batch.id,
    status,
    processedCount,
    duplicateCount,
    reviewCount,
    failedCount,
  };
}

export async function dismissPosTransaction(
  user: PosSalesActor,
  transactionId: string,
  reason: string,
) {
  const txn = await prisma.posTransaction.findUnique({
    where: { id: transactionId },
  });
  if (!txn) return { ok: false as const, error: "Transaction not found." };
  try {
    assertOutletAccess(user, txn.outletId);
  } catch {
    return { ok: false as const, error: "You do not have access to that outlet." };
  }
  if (txn.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return {
      ok: false as const,
      error: "Processed transactions cannot be dismissed.",
    };
  }
  const note = String(reason ?? "").trim();
  if (!note) {
    return { ok: false as const, error: "A dismissal reason is required." };
  }

  await prisma.posTransaction.update({
    where: { id: txn.id },
    data: {
      status: POS_TRANSACTION_STATUS.DISMISSED,
      reviewResolution: POS_REVIEW_RESOLUTION.DISMISSED,
      resolutionNote: note,
      resolvedAt: new Date(),
      resolvedById: user.id,
    },
  });
  return { ok: true as const };
}

export async function retryPosTransaction(
  user: PosSalesActor,
  transactionId: string,
) {
  const txn = await prisma.posTransaction.findUnique({
    where: { id: transactionId },
    include: { lines: true },
  });
  if (!txn) return { ok: false as const, error: "Transaction not found." };
  try {
    assertOutletAccess(user, txn.outletId);
  } catch {
    return { ok: false as const, error: "You do not have access to that outlet." };
  }
  if (txn.status === POS_TRANSACTION_STATUS.PROCESSED) {
    return { ok: true as const, alreadyProcessed: true, transactionId: txn.id };
  }
  if (txn.transactionType === POS_TRANSACTION_TYPE.SALE) {
    const result = await processPosTransaction(user, {
      outletId: txn.outletId,
      externalId: txn.externalId,
      sourceProvider: txn.sourceProvider,
      transactionAt: txn.transactionAt,
      lines: txn.lines.map((l) => ({
        externalProductId: l.externalProductId,
        productName: l.productName,
        quantitySold: l.quantitySold,
      })),
    });
    if (result.ok) {
      await prisma.posTransaction.update({
        where: { id: txn.id },
        data: {
          reviewResolution: POS_REVIEW_RESOLUTION.RETRIED,
          resolvedAt: new Date(),
          resolvedById: user.id,
          importBatchId: txn.importBatchId,
        },
      });
    }
    return result;
  }
  if (
    txn.transactionType === POS_TRANSACTION_TYPE.VOID ||
    txn.transactionType === POS_TRANSACTION_TYPE.REFUND
  ) {
    return processVoidOrRefund(user, {
      outletId: txn.outletId,
      externalId: txn.externalId,
      sourceProvider: txn.sourceProvider,
      transactionType: txn.transactionType as "VOID" | "REFUND",
      transactionAt: txn.transactionAt,
      originalExternalId: txn.originalExternalId,
      originalTransactionId: txn.originalTransactionId,
      preparationStatus: (txn.preparationStatus as
        | "UNKNOWN"
        | "BEFORE_PREP"
        | "AFTER_PREP"
        | "NOT_APPLICABLE") ?? POS_PREPARATION_STATUS.UNKNOWN,
      importBatchId: txn.importBatchId,
      contentHash: txn.contentHash,
      rawPayloadJson: txn.rawPayloadJson,
      lines: txn.lines.map((l) => ({
        externalProductId: l.externalProductId,
        productName: l.productName,
        quantitySold: l.quantitySold,
        externalLineId: l.externalLineId,
      })),
    });
  }
  return { ok: false as const, error: "Unsupported transaction type for retry." };
}

export async function getImportBatch(user: PosSalesActor, batchId: string) {
  const batch = await prisma.posImportBatch.findUnique({
    where: { id: batchId },
    include: {
      outlet: { select: { id: true, name: true } },
      transactions: {
        orderBy: { createdAt: "asc" },
        take: 200,
        select: {
          id: true,
          externalId: true,
          transactionType: true,
          status: true,
          reviewReason: true,
          reviewCode: true,
          transactionAt: true,
        },
      },
    },
  });
  if (!batch) return null;
  try {
    assertOutletAccess(user, batch.outletId);
  } catch {
    return null;
  }
  return batch;
}

export async function listImportBatches(
  user: PosSalesActor,
  outletId: string,
  take = 20,
) {
  assertOutletAccess(user, outletId);
  return prisma.posImportBatch.findMany({
    where: { outletId },
    orderBy: { createdAt: "desc" },
    take,
  });
}
