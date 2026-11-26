import { apiJson, apiOptions, ApiError, handleApiError, requireApiUser } from "@/lib/api";
import { assertOutletAccess, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  AREA_LABELS,
  STOCK_TAKE_STATUS,
  categoryMatchesArea,
} from "@/lib/constants";
import {
  COUNT_METHOD_LABELS,
  QUALITY_LABELS,
  preferredCountMethod,
  parseOpenedJson,
  parseWeightJson,
  reviewVariance,
} from "@/lib/stock-measure";

export function OPTIONS() {
  return apiOptions();
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser();
    const { id } = await context.params;

    const stockTake = await prisma.stockTake.findUnique({
      where: { id },
      include: {
        outlet: { select: { name: true, isDemo: true } },
        user: { select: { name: true } },
        lines: {
          include: {
            item: { include: { category: true } },
          },
        },
        photos: {
          orderBy: { createdAt: "desc" },
          take: 12,
        },
      },
    });

    if (!stockTake) throw new ApiError(404, "Stock take not found.");

    try {
      assertOutletAccess(user, stockTake.outletId);
    } catch {
      throw new ApiError(404, "Stock take not found.");
    }

    const [categoriesRaw, outletStock] = await Promise.all([
      prisma.category.findMany({
        where: {
          items: {
            some: { isActive: true, isDemo: stockTake.outlet.isDemo },
          },
        },
        include: {
          items: {
            where: { isActive: true, isDemo: stockTake.outlet.isDemo },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.outletStock.findMany({
        where: { outletId: stockTake.outletId },
        select: { itemId: true, quantity: true, unitPrice: true },
      }),
    ]);

    const stockByItem = new Map(outletStock.map((row) => [row.itemId, row]));
    const lineByItem = new Map(stockTake.lines.map((line) => [line.itemId, line]));

    const categories = categoriesRaw
      .filter((category) => categoryMatchesArea(category.area, stockTake.area))
      .map((category) => ({
        id: category.id,
        name: category.name,
        items: category.items.map((item) => {
          const stock = stockByItem.get(item.id);
          const line = lineByItem.get(item.id);
          const unitPrice = line?.unitPrice ?? stock?.unitPrice ?? item.referencePrice;
          const onRecord = stock?.quantity ?? 0;
          const expectedQty = line?.expectedQty ?? onRecord;
          const variance =
            line !== undefined
              ? reviewVariance(expectedQty, line.countedQty, unitPrice)
              : null;
          let breakdown = null;
          if (line?.breakdownJson) {
            try {
              breakdown = JSON.parse(line.breakdownJson);
            } catch {
              breakdown = null;
            }
          }
          return {
            id: item.id,
            name: item.brand ? `${item.brand} ${item.name}` : item.name,
            sku: item.sku,
            unit: item.unit,
            onRecord,
            expectedQty: line?.expectedQty ?? null,
            varianceQty: line?.varianceQty ?? variance?.difference ?? null,
            reconciliationStatus: line?.reconciliationStatus ?? null,
            financialVariance: isSuperAdmin(user)
              ? (line?.financialVariance ?? null)
              : null,
            breakdown,
            investigationReason: line?.investigationReason ?? null,
            investigationNote: line?.investigationNote ?? null,
            unitPrice,
            lineId: line?.id ?? null,
            countedQty: line?.countedQty ?? null,
            imageUrl: item.imageUrl,
            countMethod: item.countMethod,
            countMethodLabel: COUNT_METHOD_LABELS[preferredCountMethod(item.countMethod)],
            savedMethod: line?.countMethod ?? null,
            weighKind: item.weighKind,
            defaultContainerCapacity: item.defaultContainerCapacity,
            defaultContainerUnit: item.defaultContainerUnit,
            defaultUnitsPerPack: item.defaultUnitsPerPack,
            defaultBagWeight: item.defaultBagWeight,
            defaultBagWeightUnit: item.defaultBagWeightUnit,
            emptyBottleWeightG: item.emptyBottleWeightG,
            fullBottleWeightG: item.fullBottleWeightG,
            calibrationNotes: item.calibrationNotes,
            defaultTareWeightG: item.defaultTareWeightG,
            measureQuality: line?.measureQuality ?? null,
            qualityLabel:
              line?.measureQuality && line.measureQuality in QUALITY_LABELS
                ? QUALITY_LABELS[line.measureQuality as keyof typeof QUALITY_LABELS]
                : null,
            fullCount: line?.fullCount ?? null,
            measureSize: line?.measureSize ?? null,
            measureSizeUnit: line?.measureSizeUnit ?? null,
            looseQty: line?.looseQty ?? null,
            opened: parseOpenedJson(line?.openedJson),
            weight: parseWeightJson(line?.weightJson),
            variance,
          };
        }),
      }));

    const totalItems = categories.reduce((sum, category) => sum + category.items.length, 0);
    const countedItems = categories.reduce(
      (sum, category) =>
        sum + category.items.filter((item) => item.lineId).length,
      0,
    );

    const counted = stockTake.lines.map((line) => {
      const onRecord = stockByItem.get(line.itemId)?.quantity ?? line.previousQty;
      const variance = reviewVariance(onRecord, line.countedQty, line.unitPrice);
      return {
        id: line.itemId,
        lineId: line.id,
        name: line.item.brand
          ? `${line.item.brand} ${line.item.name}`
          : line.item.name,
        sku: line.item.sku,
        unit: line.item.unit,
        category: line.item.category.name,
        categoryId: line.item.category.id,
        countedQty: line.countedQty,
        unitPrice: line.unitPrice,
        imageUrl: line.item.imageUrl,
        onRecord,
        countMethod: line.countMethod ?? line.item.countMethod,
        qualityLabel:
          line.measureQuality && line.measureQuality in QUALITY_LABELS
            ? QUALITY_LABELS[line.measureQuality as keyof typeof QUALITY_LABELS]
            : null,
        variance,
      };
    });

    const totalValue = counted.reduce(
      (sum, item) => sum + item.countedQty * item.unitPrice,
      0,
    );

    return apiJson({
      id: stockTake.id,
      reference: stockTake.reference,
      area: stockTake.area,
      areaLabel: AREA_LABELS[stockTake.area] ?? stockTake.area,
      status: stockTake.status,
      isDraft: stockTake.status === STOCK_TAKE_STATUS.DRAFT,
      note: stockTake.note,
      outletName: stockTake.outlet.name,
      countedBy: stockTake.user.name,
      createdAt: stockTake.createdAt.toISOString(),
      submittedAt: stockTake.submittedAt?.toISOString() ?? null,
      canEditPrices: isSuperAdmin(user),
      progress: { counted: countedItems, total: totalItems },
      totalValue,
      categories,
      counted,
      photos: stockTake.photos.map((photo) => ({
        id: photo.id,
        url: photo.url,
        status: photo.status,
        detectedCount: photo.detectedCount,
        provider: photo.provider,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
