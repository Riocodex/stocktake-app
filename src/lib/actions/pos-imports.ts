"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import {
  POS_MAPPING_TARGET,
  POS_PREPARATION_STATUS,
  POS_SOURCE_PROVIDER,
} from "@/lib/constants";
import {
  DEFAULT_POS_CSV_COLUMN_MAP,
  type PosCsvColumnMap,
  type PosCsvField,
} from "@/lib/pos-csv";
import {
  createImportPreview,
  dismissPosTransaction,
  processImportBatch,
  retryPosTransaction,
} from "@/lib/pos-imports";
import { confirmVoidInventoryTreatment } from "@/lib/pos-reversals";
import { upsertPosProductMapping } from "@/lib/pos-sales";

function revalidateImportPaths() {
  revalidatePath("/app/sales");
  revalidatePath("/app/inventory");
  revalidatePath("/app/inventory/history");
  revalidatePath("/app/stock-takes");
}

export type PosImportActionResult = {
  error: string | null;
  message?: string;
  batchId?: string;
  preview?: Awaited<ReturnType<typeof createImportPreview>>;
  process?: Awaited<ReturnType<typeof processImportBatch>>;
};

function parseColumnMap(formData: FormData): PosCsvColumnMap {
  const map: PosCsvColumnMap = { ...DEFAULT_POS_CSV_COLUMN_MAP };
  const fields: PosCsvField[] = [
    "transactionId",
    "transactionLineId",
    "transactionTimestamp",
    "productId",
    "productName",
    "quantity",
    "transactionType",
    "originalTransactionReference",
    "unitSellingPrice",
    "currency",
  ];
  for (const field of fields) {
    const value = String(formData.get(`map_${field}`) ?? "").trim();
    if (value) map[field] = value;
  }
  return map;
}

export async function previewSalesImportAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "Choose a CSV file to upload." };
  }
  if (file.size === 0) {
    return { error: "CSV file is empty." };
  }
  const csvText = await file.text();
  const result = await createImportPreview(user, {
    outletId: String(formData.get("outletId") ?? ""),
    sourceProvider: String(
      formData.get("sourceProvider") ?? POS_SOURCE_PROVIDER.CSV,
    ),
    filename: file.name || "upload.csv",
    csvText,
    columnMap: parseColumnMap(formData),
  });
  if (!result.ok) {
    return { error: result.error };
  }
  revalidateImportPaths();
  return {
    error: null,
    message: `Preview ready: ${result.transactionCount} transaction(s). Inventory was not modified.`,
    batchId: result.batchId,
    preview: result,
  };
}

export async function confirmSalesImportAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const batchId = String(formData.get("batchId") ?? "").trim();
  if (!batchId) return { error: "Missing import batch." };
  const voidPrepRaw = String(formData.get("voidPreparation") ?? "UNKNOWN");
  const voidPrep =
    voidPrepRaw === POS_PREPARATION_STATUS.BEFORE_PREP ||
    voidPrepRaw === POS_PREPARATION_STATUS.AFTER_PREP
      ? voidPrepRaw
      : POS_PREPARATION_STATUS.UNKNOWN;

  const result = await processImportBatch(user, batchId, {
    defaultVoidPreparation: voidPrep,
  });
  if (!result.ok) return { error: result.error };
  revalidateImportPaths();
  return {
    error: null,
    message: `Import ${result.status}: processed ${result.processedCount}, duplicates ${result.duplicateCount}, review ${result.reviewCount}, failed ${result.failedCount}.`,
    batchId: result.batchId,
    process: result,
  };
}

export async function upsertMappingFromImportAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const targetType = String(formData.get("targetType") ?? "");
  if (
    targetType !== POS_MAPPING_TARGET.DISH &&
    targetType !== POS_MAPPING_TARGET.ITEM
  ) {
    return { error: "Choose dish or inventory item mapping." };
  }
  const result = await upsertPosProductMapping(user, {
    outletId: String(formData.get("outletId") ?? ""),
    sourceProvider: String(
      formData.get("sourceProvider") ?? POS_SOURCE_PROVIDER.CSV,
    ),
    externalProductId: String(formData.get("externalProductId") ?? ""),
    externalName: String(formData.get("externalName") ?? "") || null,
    targetType,
    dishId: String(formData.get("dishId") ?? "") || null,
    itemId: String(formData.get("itemId") ?? "") || null,
    quantityPerSale: Number(formData.get("quantityPerSale") ?? 1),
  });
  if (!result.ok) return { error: result.error };
  revalidateImportPaths();
  return {
    error: null,
    message: `Mapped ${result.mapping.externalProductId}. Historical consumption was not rewritten.`,
  };
}

export async function retryTransactionAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const id = String(formData.get("transactionId") ?? "");
  const result = await retryPosTransaction(user, id);
  if (!result.ok) return { error: result.error };
  revalidateImportPaths();
  return { error: null, message: "Transaction retried." };
}

export async function dismissTransactionAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const result = await dismissPosTransaction(
    user,
    String(formData.get("transactionId") ?? ""),
    String(formData.get("reason") ?? ""),
  );
  if (!result.ok) return { error: result.error };
  revalidateImportPaths();
  return {
    error: null,
    message:
      "Dismissed with recorded reason. It remains visible for reconciliation completeness.",
  };
}

export async function confirmVoidTreatmentAction(
  _prev: PosImportActionResult,
  formData: FormData,
): Promise<PosImportActionResult> {
  const user = await requireUser();
  const prep = String(formData.get("preparationStatus") ?? "");
  if (prep !== "BEFORE_PREP" && prep !== "AFTER_PREP") {
    return { error: "Choose before or after preparation." };
  }
  const result = await confirmVoidInventoryTreatment(user, {
    transactionId: String(formData.get("transactionId") ?? ""),
    preparationStatus: prep,
    confirmPhysicalReturn: formData.get("confirmPhysicalReturn") === "1",
  });
  if (!result.ok) return { error: result.error };
  revalidateImportPaths();
  return {
    error: null,
    message: result.reversed
      ? "Inventory treatment applied with historical reversal."
      : "Cancellation recorded without inventory restoration.",
  };
}
