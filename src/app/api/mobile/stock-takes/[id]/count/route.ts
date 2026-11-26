import { NextRequest } from "next/server";

import {
  apiJson,
  apiOptions,
  ApiError,
  handleApiError,
  readJson,
  requireApiUser,
} from "@/lib/api";
import { assertOutletAccess, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { STOCK_TAKE_STATUS } from "@/lib/constants";
import { recordStockCount } from "@/lib/stock-count";
import { parseCountRequest } from "@/lib/stock-measure";

export function OPTIONS() {
  return apiOptions();
}

async function loadDraft(id: string) {
  const user = await requireApiUser();
  const stockTake = await prisma.stockTake.findUnique({ where: { id } });
  if (!stockTake) throw new ApiError(404, "Stock take not found.");
  try {
    assertOutletAccess(user, stockTake.outletId);
  } catch {
    throw new ApiError(404, "Stock take not found.");
  }
  if (stockTake.status === STOCK_TAKE_STATUS.SUBMITTED) {
    throw new ApiError(409, "This stock take has already been submitted.");
  }
  return { user, stockTake };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { user } = await loadDraft(id);
    const body = await readJson<{
      itemId?: string;
      countedQty?: number;
      unitPrice?: number;
      measurement?: unknown;
    }>(request);

    const itemId = String(body.itemId ?? "");
    if (!itemId) throw new ApiError(400, "Pick a product to count.");

    const parsed = body.measurement
      ? parseCountRequest(body.measurement)
      : parseCountRequest({
          method: "DIRECT",
          quantity: body.countedQty,
        });
    if (!parsed.ok) throw new ApiError(400, parsed.error);

    const requestedPrice = Number(body.unitPrice);
    const saved = await recordStockCount({
      user,
      stockTakeId: id,
      itemId,
      request: parsed.request,
      unitPrice: Number.isFinite(requestedPrice) ? requestedPrice : null,
      canEditPrice: isSuperAdmin(user),
    });

    const item = await prisma.inventoryItem.findUnique({
      where: { id: itemId },
      select: { name: true },
    });

    return apiJson({
      lineId: saved.lineId,
      itemId,
      countedQty: saved.countedQty,
      unitPrice: saved.unitPrice,
      countMethod: saved.method,
      measureQuality: saved.quality,
      estimated: saved.quality === "ESTIMATED",
      calculatedFromWeight: saved.quality === "WEIGHED",
      expectedQty: saved.expectedQty,
      varianceQty: saved.varianceQty,
      financialVariance: isSuperAdmin(user) ? saved.financialVariance : null,
      reconciliationStatus: saved.reconciliationStatus,
      message: `${item?.name ?? "Product"} counted`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    await loadDraft(id);
    const body = await readJson<{ itemId?: string; lineId?: string }>(request);

    if (body.lineId) {
      await prisma.stockTakeLine.deleteMany({
        where: { id: body.lineId, stockTakeId: id },
      });
    } else if (body.itemId) {
      await prisma.stockTakeLine.deleteMany({
        where: { stockTakeId: id, itemId: body.itemId },
      });
    } else {
      throw new ApiError(400, "Say which product to remove.");
    }

    return apiJson({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
