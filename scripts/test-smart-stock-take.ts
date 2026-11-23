import assert from "node:assert/strict";

import { prisma } from "../src/lib/db";
import { STOCK_MOVEMENT_TYPE, STOCK_TAKE_STATUS } from "../src/lib/constants";
import { StockCountError, recordStockCount, type CountActor } from "../src/lib/stock-count";
import { submitStockTake } from "../src/lib/stock";
import {
  calculateStockMeasure,
  parseCountRequest,
  reviewVariance,
  roundStockQty,
} from "../src/lib/stock-measure";

function pass(label: string) {
  console.log(`PASS  ${label}`);
}

function actor(user: {
  id: string;
  role: string;
  outletId: string | null;
}): CountActor {
  return { id: user.id, role: user.role, outletId: user.outletId };
}

function expectQty(
  label: string,
  result: ReturnType<typeof calculateStockMeasure>,
  quantity: number,
  quality: string,
) {
  assert.equal(result.ok, true, label);
  if (!result.ok) return;
  assert.equal(roundStockQty(result.countedQty), quantity, label);
  assert.equal(result.quality, quality, label);
}

// 1. Direct count
expectQty(
  "direct count",
  calculateStockMeasure({ method: "DIRECT", stockUnit: "can", quantity: 35 }),
  35,
  "COUNTED",
);
pass("1 direct count");

// 2. Full packs plus loose units
expectQty(
  "pack count",
  calculateStockMeasure({
    method: "PACK",
    stockUnit: "can",
    fullCount: 2,
    size: 24,
    sizeUnit: "can",
    looseQty: 7,
  }),
  55,
  "COUNTED",
);
pass("2 packs plus loose units");

// 3. Liquid full bottles
expectQty(
  "full bottles",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    opened: [],
  }),
  2,
  "ESTIMATED",
);
pass("3 liquid full bottles");

// 4. Partially filled bottle
expectQty(
  "partial bottle",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 40 }],
  }),
  2.4,
  "ESTIMATED",
);
pass("4 partial bottle");

// 5. Multiple opened bottles
expectQty(
  "multiple bottles",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 3,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 70 }, { percent: 20 }],
  }),
  3.9,
  "ESTIMATED",
);
pass("5 multiple opened bottles");

// 6. Bulk bags
expectQty(
  "bulk bags",
  calculateStockMeasure({
    method: "BULK",
    stockUnit: "kg",
    fullCount: 3,
    size: 5,
    sizeUnit: "kg",
    opened: [{ percent: 40 }],
  }),
  17,
  "ESTIMATED",
);
pass("6 bulk bags");

// 7. Multiple opened bags
expectQty(
  "multiple bags",
  calculateStockMeasure({
    method: "BULK",
    stockUnit: "kg",
    fullCount: 1,
    size: 5,
    sizeUnit: "kg",
    opened: [{ percent: 50 }, { percent: 25 }],
  }),
  8.75,
  "ESTIMATED",
);
pass("7 multiple opened bags");

// 8. L/ml
expectQty(
  "litres to ml",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "ml",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 40 }],
  }),
  2400,
  "ESTIMATED",
);
expectQty(
  "ml to litres",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "litre",
    fullCount: 0,
    size: 750,
    sizeUnit: "ml",
    opened: [{ percent: 50, capacity: 500, capacityUnit: "ml" }],
  }),
  0.25,
  "ESTIMATED",
);
pass("8 L/ml conversions");

// 9. kg/g
expectQty(
  "kg to g",
  calculateStockMeasure({
    method: "BULK",
    stockUnit: "g",
    fullCount: 3,
    size: 5,
    sizeUnit: "kg",
    opened: [{ percent: 40 }],
  }),
  17000,
  "ESTIMATED",
);
expectQty(
  "g to kg",
  calculateStockMeasure({
    method: "BULK",
    stockUnit: "kg",
    fullCount: 1,
    size: 500,
    sizeUnit: "g",
  }),
  0.5,
  "ESTIMATED",
);
pass("9 kg/g conversions");

// 10. Invalid units
{
  const liquid = calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 1,
    size: 1,
    sizeUnit: "kg",
  });
  assert.equal(liquid.ok, false);
  const pack = calculateStockMeasure({
    method: "PACK",
    stockUnit: "kg",
    fullCount: 1,
    size: 24,
    sizeUnit: "can",
    looseQty: 0,
  });
  assert.equal(pack.ok, false);
  const mixed = calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "bottle",
    fullCount: 1,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 50, capacity: 500, capacityUnit: "ml" }],
  });
  assert.equal(mixed.ok, false);
  pass("10 invalid units");
}

// 11. Zero
expectQty(
  "zero direct",
  calculateStockMeasure({ method: "DIRECT", stockUnit: "can", quantity: 0 }),
  0,
  "COUNTED",
);
expectQty(
  "zero liquid",
  calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 0,
    size: 1,
    sizeUnit: "L",
  }),
  0,
  "ESTIMATED",
);
pass("11 zero quantities");

// 12. Negative
{
  const direct = calculateStockMeasure({
    method: "DIRECT",
    stockUnit: "can",
    quantity: -1,
  });
  const packs = calculateStockMeasure({
    method: "PACK",
    stockUnit: "can",
    fullCount: -1,
    size: 24,
    sizeUnit: "can",
  });
  assert.equal(direct.ok, false);
  assert.equal(packs.ok, false);
  pass("12 negative quantities");
}

// 13. Invalid percentages
for (const percent of [-10, 15, 110, Number.NaN]) {
  const result = calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 0,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent }],
  });
  assert.equal(result.ok, false, `percent ${percent}`);
}
pass("13 invalid percentages");

// 14. Final quantity ignores a client-supplied total
{
  const result = calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    quantity: 999,
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 40 }],
  });
  expectQty("server total", result, 2.4, "ESTIMATED");
  pass("14 server calculates the final quantity");
}

// 15. Variance
{
  const review = reviewVariance(20, 17, 4);
  assert.equal(review.difference, -3);
  assert.equal(review.valueDifference, -12);
  assert.equal(review.significant, false);
  const severe = reviewVariance(10, 4, 2);
  assert.equal(severe.significant, true);
  assert.equal(severe.valueDifference, -12);
  pass("15 expected versus counted variance");
}

// 21. Web form and mobile JSON parse to the same quantity
{
  const web = parseCountRequest({
    method: "PACK",
    fullCount: "2",
    size: "24",
    sizeUnit: "can",
    looseQty: "7",
    openedJson: "[]",
  });
  const mobile = parseCountRequest({
    method: "PACK",
    fullCount: 2,
    size: 24,
    sizeUnit: "can",
    looseQty: 7,
    opened: [],
  });
  assert.equal(web.ok, true);
  assert.equal(mobile.ok, true);
  if (web.ok && mobile.ok) {
    const left = calculateStockMeasure({ ...web.request, stockUnit: "can" });
    const right = calculateStockMeasure({ ...mobile.request, stockUnit: "can" });
    assert.equal(left.ok && right.ok, true);
    if (left.ok && right.ok) {
      assert.equal(left.countedQty, right.countedQty);
      assert.equal(roundStockQty(left.countedQty), 55);
    }
  }
  pass("21 web and mobile use the same calculation");
}

async function main() {
  const superUser = await prisma.user.findUnique({
    where: { email: "super@juniperkitchen.com" },
  });
  const outletAdmin = await prisma.user.findUnique({
    where: { email: "harbour@juniperkitchen.com" },
  });
  const category = await prisma.category.findFirst();
  const otherOutlet = await prisma.outlet.findFirst({
    where: { id: { not: outletAdmin?.outletId ?? "" }, isActive: true },
  });
  if (!superUser || !outletAdmin?.outletId || !category || !otherOutlet) {
    throw new Error("Seed data is missing. Run npm run setup before this test.");
  }

  const stamp = Date.now().toString(36);
  const createdItemIds: string[] = [];
  const stockTakeIds: string[] = [];

  async function makeItem(name: string, unit: string, extra: Record<string, unknown> = {}) {
    const item = await prisma.inventoryItem.create({
      data: {
        sku: `SST-${stamp}-${createdItemIds.length}`,
        name,
        categoryId: category!.id,
        unit,
        referencePrice: 4,
        ...extra,
      },
    });
    createdItemIds.push(item.id);
    return item;
  }

  async function stock(outletId: string, itemId: string, quantity: number) {
    return prisma.outletStock.create({
      data: { outletId, itemId, quantity, unitPrice: 4 },
    });
  }

  try {
    const outletId = otherOutlet.id;
    const take = await prisma.stockTake.create({
      data: {
        reference: `SST-${stamp}`,
        outletId,
        userId: superUser.id,
        area: "BAR",
      },
    });
    stockTakeIds.push(take.id);
    const superActor = actor(superUser);

    const cola = await makeItem("SST Cola", "can", { defaultUnitsPerPack: 24, countMethod: "PACK" });
    await stock(outletId, cola.id, 10);

    const overridden = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: cola.id,
      request: { method: "PACK", fullCount: 2, size: 10, sizeUnit: "can", looseQty: 0 },
    });
    assert.equal(overridden.countedQty, 20);
    const colaAfterOverride = await prisma.inventoryItem.findUnique({ where: { id: cola.id } });
    assert.equal(colaAfterOverride?.defaultUnitsPerPack, 24);
    const stockMid = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: cola.id } },
    });
    assert.equal(stockMid?.quantity, 10);
    pass("16 no stock change before confirmation");
    pass("temporary pack override does not change the item default");

    const packed = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: cola.id,
      request: { method: "PACK", fullCount: 2, size: 24, sizeUnit: "can", looseQty: 7 },
    });
    assert.equal(packed.countedQty, 55);

    const aperol = await makeItem("SST Aperol", "L", {
      countMethod: "LIQUID",
      defaultContainerCapacity: 1,
      defaultContainerUnit: "L",
    });
    await stock(outletId, aperol.id, 0);
    const liquid = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: aperol.id,
      request: {
        method: "LIQUID",
        fullCount: 2,
        size: 1,
        sizeUnit: "L",
        opened: [{ percent: 40 }],
      },
    });
    assert.equal(liquid.countedQty, 2.4);
    assert.equal(liquid.quality, "ESTIMATED");

    const flour = await makeItem("SST Flour", "kg", {
      countMethod: "BULK",
      defaultBagWeight: 5,
      defaultBagWeightUnit: "kg",
    });
    await stock(outletId, flour.id, 20);
    const bags = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: flour.id,
      request: {
        method: "BULK",
        fullCount: 3,
        size: 5,
        sizeUnit: "kg",
        opened: [{ percent: 40 }],
      },
    });
    assert.equal(bags.countedQty, 17);

    const legacyItem = await makeItem("SST Legacy", "unit", { countMethod: "DIRECT" });
    await stock(outletId, legacyItem.id, 4);
    const legacy = await prisma.stockTakeLine.create({
      data: {
        stockTakeId: take.id,
        itemId: legacyItem.id,
        countedQty: 4,
        previousQty: 4,
        unitPrice: 4,
        previousPrice: 4,
        source: "MANUAL",
      },
    });
    assert.equal(legacy.countMethod, null);
    pass("19 historical line has no measurement fields");

    const manualItem = await makeItem("SST Manual", "unit");
    await stock(outletId, manualItem.id, 3);
    const manual = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: manualItem.id,
      request: { method: "MANUAL", quantity: 9 },
    });
    assert.equal(manual.countedQty, 9);
    assert.equal(manual.quality, "MANUAL");
    pass("22 manual quantity entry still saves");

    const movementsBefore = await prisma.stockMovement.count({
      where: { itemId: { in: createdItemIds } },
    });
    assert.equal(movementsBefore, 0);

    await submitStockTake(take.id, { updatePrices: false });

    const colaStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: cola.id } },
    });
    const aperolStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: aperol.id } },
    });
    const flourStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: flour.id } },
    });
    const legacyStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: legacyItem.id } },
    });
    const manualStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: manualItem.id } },
    });
    assert.equal(colaStock?.quantity, 55);
    assert.equal(aperolStock?.quantity, 2.4);
    assert.equal(flourStock?.quantity, 17);
    assert.equal(legacyStock?.quantity, 4);
    assert.equal(manualStock?.quantity, 9);
    pass("14 persisted final quantities");

    const legacyAfter = await prisma.stockTakeLine.findUnique({ where: { id: legacy.id } });
    assert.equal(legacyAfter?.countMethod, null);
    assert.equal(legacyAfter?.countedQty, 4);
    pass("19 historical stock take stays readable");

    const colaMove = await prisma.stockMovement.findFirst({
      where: { itemId: cola.id, referenceId: packed.lineId },
    });
    assert.equal(colaMove?.movementType, STOCK_MOVEMENT_TYPE.STOCK_TAKE_ADJUSTMENT);
    assert.equal(colaMove?.quantityChange, 45);
    assert.equal(colaMove?.quantityBefore, 10);
    assert.equal(colaMove?.quantityAfter, 55);
    const flourMove = await prisma.stockMovement.findFirst({
      where: { itemId: flour.id },
    });
    assert.equal(flourMove?.quantityChange, -3);
    const legacyMoves = await prisma.stockMovement.count({ where: { itemId: legacyItem.id } });
    assert.equal(legacyMoves, 0);
    pass("17 stock movement matches the variance");

    const log = await prisma.activityLog.findFirst({
      where: { action: "STOCK_TAKE_SUBMITTED", detail: { contains: take.reference } },
    });
    assert.ok(log);
    pass("activity log still recorded");

    await assert.rejects(() => submitStockTake(take.id), /already been submitted/);
    const colaAfterSecond = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: cola.id } },
    });
    const colaMoves = await prisma.stockMovement.count({ where: { itemId: cola.id } });
    assert.equal(colaAfterSecond?.quantity, 55);
    assert.equal(colaMoves, 1);
    const filed = await prisma.stockTake.findUnique({ where: { id: take.id } });
    assert.equal(filed?.status, STOCK_TAKE_STATUS.SUBMITTED);
    pass("18 duplicate confirmation does not adjust stock again");

    const blocked = await prisma.stockTake.create({
      data: {
        reference: `SST-BLOCK-${stamp}`,
        outletId,
        userId: superUser.id,
        area: "BAR",
      },
    });
    stockTakeIds.push(blocked.id);
    await assert.rejects(
      () =>
        recordStockCount({
          user: actor(outletAdmin),
          stockTakeId: blocked.id,
          itemId: cola.id,
          request: { method: "DIRECT", quantity: 1 },
        }),
      (error: unknown) => error instanceof StockCountError,
    );
    const blockedStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: cola.id } },
    });
    assert.equal(blockedStock?.quantity, 55);
    pass("20 outlet admin cannot count another outlet");

    console.log("\nAll smart stock take tests passed.");
  } finally {
    const lineIds = (
      await prisma.stockTakeLine.findMany({
        where: { itemId: { in: createdItemIds } },
        select: { id: true },
      })
    ).map((line) => line.id);
    await prisma.stockMovement.deleteMany({
      where: { itemId: { in: createdItemIds } },
    });
    await prisma.activityLog.deleteMany({
      where: { detail: { contains: `SST-${stamp}` } },
    });
    await prisma.activityLog.deleteMany({
      where: { detail: { contains: `SST-BLOCK-${stamp}` } },
    });
    if (lineIds.length > 0) {
      await prisma.priceHistory.deleteMany({
        where: { itemId: { in: createdItemIds } },
      });
    }
    await prisma.stockTake.deleteMany({ where: { id: { in: stockTakeIds } } });
    await prisma.outletStock.deleteMany({ where: { itemId: { in: createdItemIds } } });
    await prisma.inventoryItem.deleteMany({ where: { id: { in: createdItemIds } } });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
