"use server";

import { revalidatePath } from "next/cache";

import { requireUser, isSuperAdmin } from "@/lib/auth";
import { POS_MAPPING_TARGET, POS_SOURCE_PROVIDER } from "@/lib/constants";
import { resetPosDemo, setupPosDemo } from "@/lib/pos-demo";
import {
  previewPosSale,
  processPosTransaction,
  type ProcessPosTransactionResult,
  type PosPreviewResult,
  type PosSaleLineInput,
} from "@/lib/pos-sales";

export type PosSimActionResult = {
  error: string | null;
  message?: string;
  transactionId?: string;
  preview?: PosPreviewResult;
  process?: ProcessPosTransactionResult;
};

function revalidatePosPaths() {
  revalidatePath("/app/sales");
  revalidatePath("/app/inventory");
  revalidatePath("/app/inventory/history");
  revalidatePath("/app/products");
  revalidatePath("/app/products/dishes");
  revalidatePath("/app/stock-takes");
  revalidatePath("/app");
}

export async function setupPosDemoAction(): Promise<PosSimActionResult> {
  const user = await requireUser();
  if (!isSuperAdmin(user)) {
    return { error: "Only a super admin can set up the POS demo." };
  }
  try {
    const result = await setupPosDemo(user);
    revalidatePosPaths();
    return {
      error: null,
      message: `Optional sandbox ready at ${result.outletName}: ${result.dishCount} dishes, ${result.directCount} bottled products, ${result.itemCount} ingredients. Existing outlets were not modified.`,
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Demo setup failed.",
    };
  }
}

export async function resetPosDemoAction(): Promise<PosSimActionResult> {
  const user = await requireUser();
  if (!isSuperAdmin(user)) {
    return { error: "Only a super admin can reset the POS demo." };
  }
  try {
    await resetPosDemo(user);
    revalidatePosPaths();
    return {
      error: null,
      message:
        "POS demo sandbox cleared. Existing outlet inventory was not touched.",
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Demo reset failed.",
    };
  }
}

export async function previewPosSaleAction(
  _prev: PosSimActionResult,
  formData: FormData,
): Promise<PosSimActionResult> {
  const user = await requireUser();
  const lines = parseSaleLines(formData);
  const result = await previewPosSale(user, {
    outletId: String(formData.get("outletId") ?? ""),
    externalId: `preview-${Date.now()}`,
    sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
    lines,
    requireDemoOutlet: false,
  });

  if (!result.ok) {
    return { error: result.error, preview: result };
  }
  return {
    error: null,
    preview: result,
    message: "Preview only — inventory was not modified.",
  };
}

export async function confirmPosSaleAction(
  _prev: PosSimActionResult,
  formData: FormData,
): Promise<PosSimActionResult> {
  const user = await requireUser();
  const confirmed = String(formData.get("confirmApply") ?? "") === "1";
  if (!confirmed) {
    return {
      error:
        "Confirm that this simulated sale will modify the selected outlet's inventory before applying.",
    };
  }

  const lines = parseSaleLines(formData);
  const externalId =
    String(formData.get("externalId") ?? "").trim() ||
    `SIM-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const outletId = String(formData.get("outletId") ?? "");

  const result = await processPosTransaction(user, {
    outletId,
    externalId,
    sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
    note:
      String(formData.get("note") ?? "").trim() ||
      "Simulated POS sale — labelled SIMULATION, not real revenue",
    lines,
    requireDemoOutlet: false,
  });

  if (!result.ok) {
    revalidatePosPaths();
    return {
      error: result.error,
      process: result,
      transactionId: result.transactionId,
    };
  }

  revalidatePosPaths();
  return {
    error: null,
    process: result,
    transactionId: result.transactionId,
    message: result.alreadyProcessed
      ? "Transaction was already processed — stock was not deducted again."
      : `Simulated sale applied to inventory · ${result.consumptions.length} ingredient(s) deducted (SIMULATION).`,
  };
}

function parseSaleLines(formData: FormData): PosSaleLineInput[] {
  const rawIds = formData.getAll("externalProductId");
  const rawQtys = formData.getAll("quantitySold");
  const rawNames = formData.getAll("productName");
  const rawTypes = formData.getAll("targetType");
  const rawDishIds = formData.getAll("dishId");
  const rawItemIds = formData.getAll("itemId");
  const rawPerSale = formData.getAll("quantityPerSale");
  const lines: PosSaleLineInput[] = [];

  for (let i = 0; i < rawIds.length; i++) {
    const externalProductId = String(rawIds[i] ?? "").trim();
    const quantitySold = Number(rawQtys[i] ?? 0);
    if (!externalProductId || !(quantitySold > 0)) continue;
    const targetRaw = String(rawTypes[i] ?? "").trim();
    const targetType =
      targetRaw === POS_MAPPING_TARGET.DISH ||
      targetRaw === POS_MAPPING_TARGET.ITEM
        ? targetRaw
        : null;
    lines.push({
      externalProductId,
      productName: String(rawNames[i] ?? "").trim() || null,
      quantitySold,
      targetType,
      dishId: String(rawDishIds[i] ?? "").trim() || null,
      itemId: String(rawItemIds[i] ?? "").trim() || null,
      quantityPerSale: Number(rawPerSale[i] ?? 1) || 1,
    });
  }
  return lines;
}
