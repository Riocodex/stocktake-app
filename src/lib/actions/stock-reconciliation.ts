"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { saveInvestigationNote } from "@/lib/stock-reconciliation";

export type InvestigationActionResult = {
  error: string | null;
  message?: string;
};

export async function saveInvestigationAction(
  _prev: InvestigationActionResult,
  formData: FormData,
): Promise<InvestigationActionResult> {
  const user = await requireUser();
  const result = await saveInvestigationNote(user, {
    lineId: String(formData.get("lineId") ?? ""),
    reason: String(formData.get("reason") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!result.ok) return { error: result.error };

  const stockTakeId = String(formData.get("stockTakeId") ?? "");
  revalidatePath("/app/stock-takes");
  if (stockTakeId) revalidatePath(`/app/stock-takes/${stockTakeId}`);
  return { error: null, message: "Investigation note saved. Stock unchanged." };
}
