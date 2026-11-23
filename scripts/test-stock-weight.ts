import assert from "node:assert/strict";

import { prisma } from "../src/lib/db";
import { STOCK_MOVEMENT_TYPE, STOCK_TAKE_STATUS } from "../src/lib/constants";
import { StockCountError, recordStockCount, type CountActor } from "../src/lib/stock-count";
import { submitStockTake } from "../src/lib/stock";
import {
  calculateStockMeasure,
  parseCountRequest,
  parseWeightJson,
  roundStockQty,
  type CountRequest,
} from "../src/lib/stock-measure";

const APEROL = {
  emptyWeightG: 650,
  fullWeightG: 1650,
  bottles: [{ weightG: 1050 }, { weightG: 1250 }],
};

function pass(label: string) {
  console.log(`PASS  ${label}`);
}

function expectQty(
  label: string,
  request: CountRequest & { stockUnit: string },
  quantity: number,
) {
  const result = calculateStockMeasure({ ...request, quantity: 999 });
  assert.equal(result.ok, true, result.ok ? label : `${label}: ${result.error}`);
  if (!result.ok) return result;
  assert.equal(roundStockQty(result.countedQty), quantity, label);
  assert.equal(result.quality, "WEIGHED", label);
  assert.equal(result.method, "WEIGHT", label);
  return result;
}

function expectFail(label: string, request: CountRequest & { stockUnit: string }) {
  const result = calculateStockMeasure(request);
  assert.equal(result.ok, false, label);
  return result;
}

// 1–2. Calibration and remaining liquid. 1050g on a 650–1650g, 1L bottle is 400ml.
{
  const result = expectQty(
    "one opened bottle",
    {
      method: "WEIGHT",
      stockUnit: "ml",
      fullCount: 0,
      size: 1000,
      sizeUnit: "ml",
      weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 1050 }] },
    },
    400,
  );
  if (result.ok && result.weight) {
    assert.equal(result.weight.bottles[0]?.remainingMl, 400);
    assert.equal(result.weight.bottles[0]?.percent, 40);
    assert.equal(result.weight.emptyWeightG, 650);
    assert.equal(result.weight.fullWeightG, 1650);
  }
  pass("1 liquid bottle calibration");
  pass("2 remaining liquid calculation");
  pass("7 grams to ml from calibrated weights");
}

// 3. Empty bottle
expectQty(
  "empty bottle",
  {
    method: "WEIGHT",
    stockUnit: "ml",
    fullCount: 0,
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 650 }] },
  },
  0,
);
pass("3 empty bottle");

// 4. Full opened bottle
{
  const result = expectQty(
    "full opened bottle",
    {
      method: "WEIGHT",
      stockUnit: "L",
      fullCount: 0,
      size: 1,
      sizeUnit: "L",
      weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 1650 }] },
    },
    1,
  );
  if (result.ok && result.weight) assert.equal(result.weight.bottles[0]?.percent, 100);
  pass("4 full bottle");
}

// 5–6. Two opened bottles plus two full bottles = 3.0 L
{
  const result = expectQty(
    "aperol example",
    {
      method: "WEIGHT",
      stockUnit: "L",
      fullCount: 2,
      size: 1,
      sizeUnit: "L",
      weight: { kind: "LIQUID", ...APEROL },
    },
    3,
  );
  if (result.ok && result.weight) {
    assert.equal(result.weight.bottles[0]?.remainingMl, 400);
    assert.equal(result.weight.bottles[1]?.remainingMl, 600);
    assert.equal(result.weight.fullCount, 2);
  }
  pass("5 multiple opened bottles");
  pass("6 full plus opened bottles");
}

// 8. ml / L
expectQty(
  "ml stock from litres",
  {
    method: "WEIGHT",
    stockUnit: "ml",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", ...APEROL },
  },
  3000,
);
pass("8 ml/L conversion");

// 9. Bottle units
expectQty(
  "bottle stock unit",
  {
    method: "WEIGHT",
    stockUnit: "bottle",
    fullCount: 2,
    size: 1000,
    sizeUnit: "ml",
    weight: { kind: "LIQUID", ...APEROL },
  },
  3,
);
pass("9 bottle-unit conversion");

// 10. Gross minus tare: 7250 - 1250 = 6000g = 6kg
{
  const result = expectQty(
    "gross minus tare",
    {
      method: "WEIGHT",
      stockUnit: "kg",
      fullCount: 0,
      weight: {
        kind: "BULK",
        containers: [{ mode: "GROSS", grossWeightG: 7250, tareWeightG: 1250 }],
      },
    },
    6,
  );
  if (result.ok && result.weight) {
    assert.equal(result.weight.containers[0]?.netWeightG, 6000);
    assert.equal(result.weight.containers[0]?.grossWeightG, 7250);
    assert.equal(result.weight.containers[0]?.tareWeightG, 1250);
  }
  pass("10 bulk gross weight minus tare");
}

// 11. Net reading ignores a tare so it is not subtracted twice.
{
  const result = expectQty(
    "net reading",
    {
      method: "WEIGHT",
      stockUnit: "kg",
      fullCount: 0,
      weight: {
        kind: "BULK",
        containers: [{ mode: "NET", netWeightG: 6000, tareWeightG: 1250, grossWeightG: 7250 }],
      },
    },
    6,
  );
  if (result.ok && result.weight) {
    assert.equal(result.weight.containers[0]?.netWeightG, 6000);
    assert.equal(result.weight.containers[0]?.tareWeightG, null);
  }
  pass("11 bulk net weight");
}

// 12. Two containers, different tares: 6000g + 2500g = 8.5kg
expectQty(
  "two containers",
  {
    method: "WEIGHT",
    stockUnit: "kg",
    fullCount: 0,
    weight: {
      kind: "BULK",
      containers: [
        { mode: "GROSS", grossWeightG: 7250, tareWeightG: 1250 },
        { mode: "GROSS", grossWeightG: 3000, tareWeightG: 500 },
      ],
    },
  },
  8.5,
);
pass("12 multiple bulk containers");

// 13. 3 x 5kg plus 6kg net = 21kg
expectQty(
  "bags plus weighed container",
  {
    method: "WEIGHT",
    stockUnit: "kg",
    fullCount: 3,
    size: 5,
    sizeUnit: "kg",
    weight: {
      kind: "BULK",
      containers: [{ mode: "NET", netWeightG: 6000 }],
    },
  },
  21,
);
pass("13 full bags plus weighed opened bags");

// 14. Invalid calibration
{
  const same = expectFail("equal weights", {
    method: "WEIGHT",
    stockUnit: "L",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 650, bottles: [{ weightG: 650 }] },
  });
  const inverted = expectFail("inverted weights", {
    method: "WEIGHT",
    stockUnit: "L",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 1650, fullWeightG: 650, bottles: [{ weightG: 1000 }] },
  });
  assert.match(same.ok ? "" : same.error, /greater than the empty/);
  assert.match(inverted.ok ? "" : inverted.error, /greater than the empty/);
  const incompatible = expectFail("liquid into kg", {
    method: "WEIGHT",
    stockUnit: "kg",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 1050 }] },
  });
  assert.equal(incompatible.ok, false);
  pass("14 invalid calibration");
}

// 15. Below empty
{
  const result = expectFail("below empty", {
    method: "WEIGHT",
    stockUnit: "L",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 649 }] },
  });
  assert.match(result.ok ? "" : result.error, /cannot be less than the empty/);
  pass("15 weight below empty");
}

// 16. Above full is rejected, not clamped
{
  const result = expectFail("above full", {
    method: "WEIGHT",
    stockUnit: "L",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [{ weightG: 1651 }] },
  });
  assert.match(result.ok ? "" : result.error, /not removed automatically/);
  pass("16 weight above calibrated full");
}

// 17. Invalid tare
{
  const heavy = expectFail("tare above gross", {
    method: "WEIGHT",
    stockUnit: "kg",
    weight: { kind: "BULK", containers: [{ mode: "GROSS", grossWeightG: 1000, tareWeightG: 2000 }] },
  });
  const missing = expectFail("missing tare", {
    method: "WEIGHT",
    stockUnit: "kg",
    weight: { kind: "BULK", containers: [{ mode: "GROSS", grossWeightG: 1000 }] },
  });
  assert.match(heavy.ok ? "" : heavy.error, /cannot be greater than the gross/);
  assert.match(missing.ok ? "" : missing.error, /empty container weight/i);
  pass("17 invalid tare");
}

// 18. Negative weights
for (const request of [
  {
    method: "WEIGHT" as const,
    stockUnit: "L",
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID" as const, emptyWeightG: -1, fullWeightG: 1650, bottles: [{ weightG: 1000 }] },
  },
  {
    method: "WEIGHT" as const,
    stockUnit: "kg",
    weight: { kind: "BULK" as const, containers: [{ mode: "NET" as const, netWeightG: -5 }] },
  },
]) {
  assert.equal(calculateStockMeasure(request).ok, false);
}
pass("18 negative weights");

// 19. Missing calibration produces no quantity
{
  const result = expectFail("missing calibration", {
    method: "WEIGHT",
    stockUnit: "L",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    weight: { kind: "LIQUID", bottles: [] },
  });
  assert.match(result.ok ? "" : result.error, /incomplete/);
  assert.equal("countedQty" in result, false);
  pass("19 missing calibration");
}

// 25. Web form strings and mobile JSON use the same server calculation
{
  const web = parseCountRequest({
    method: "WEIGHT",
    fullCount: "2",
    size: "1",
    sizeUnit: "L",
    quantity: "999",
    weightJson: JSON.stringify({ kind: "LIQUID", ...APEROL }),
  });
  const mobile = parseCountRequest({
    method: "WEIGHT",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    quantity: 999,
    weight: { kind: "LIQUID", ...APEROL },
  });
  assert.equal(web.ok && mobile.ok, true);
  if (web.ok && mobile.ok) {
    const left = calculateStockMeasure({ ...web.request, stockUnit: "L" });
    const right = calculateStockMeasure({ ...mobile.request, stockUnit: "L" });
    assert.equal(left.ok && right.ok, true);
    if (left.ok && right.ok) {
      assert.equal(left.countedQty, right.countedQty);
      assert.equal(roundStockQty(left.countedQty), 3);
    }
  }
  pass("25 web and mobile use the same calculation");
}

// 26. V2 methods still calculate as before
{
  const packs = calculateStockMeasure({
    method: "PACK",
    stockUnit: "can",
    fullCount: 2,
    size: 24,
    sizeUnit: "can",
    looseQty: 7,
  });
  const liquid = calculateStockMeasure({
    method: "LIQUID",
    stockUnit: "L",
    fullCount: 2,
    size: 1,
    sizeUnit: "L",
    opened: [{ percent: 40 }],
  });
  assert.equal(packs.ok && liquid.ok, true);
  if (packs.ok && liquid.ok) {
    assert.equal(roundStockQty(packs.countedQty), 55);
    assert.equal(packs.quality, "COUNTED");
    assert.equal(roundStockQty(liquid.countedQty), 2.4);
    assert.equal(liquid.quality, "ESTIMATED");
    assert.equal(liquid.weight, null);
  }
  pass("26 existing V2 methods stay functional");
}

function actor(user: { id: string; role: string; outletId: string | null }): CountActor {
  return { id: user.id, role: user.role, outletId: user.outletId };
}

async function main() {
  const superUser = await prisma.user.findUnique({ where: { email: "super@juniperkitchen.com" } });
  const outletAdmin = await prisma.user.findUnique({ where: { email: "harbour@juniperkitchen.com" } });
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
  const outletId = otherOutlet.id;

  async function makeItem(name: string, unit: string, extra: Record<string, unknown> = {}) {
    const item = await prisma.inventoryItem.create({
      data: {
        sku: `SW-${stamp}-${createdItemIds.length}`,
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

  try {
    const take = await prisma.stockTake.create({
      data: { reference: `SW-${stamp}`, outletId, userId: superUser.id, area: "BAR" },
    });
    stockTakeIds.push(take.id);
    const superActor = actor(superUser);

    const aperol = await makeItem("SW Aperol", "L", {
      countMethod: "WEIGH",
      weighKind: "LIQUID",
      defaultContainerCapacity: 1,
      defaultContainerUnit: "L",
      emptyBottleWeightG: 650,
      fullBottleWeightG: 1650,
    });
    await prisma.outletStock.create({
      data: { outletId, itemId: aperol.id, quantity: 4, unitPrice: 4 },
    });

    const overridden = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: aperol.id,
      request: {
        method: "WEIGHT",
        fullCount: 0,
        size: 1,
        sizeUnit: "L",
        weight: { kind: "LIQUID", emptyWeightG: 700, fullWeightG: 1700, bottles: [{ weightG: 700 }] },
      },
    });
    assert.equal(overridden.countedQty, 0);
    const stillDefault = await prisma.inventoryItem.findUnique({ where: { id: aperol.id } });
    assert.equal(stillDefault?.emptyBottleWeightG, 650);
    assert.equal(stillDefault?.fullBottleWeightG, 1650);

    const weighed = await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: aperol.id,
      request: {
        method: "WEIGHT",
        fullCount: 2,
        size: 1,
        sizeUnit: "L",
        quantity: 999,
        weight: { kind: "LIQUID", ...APEROL },
      },
    });
    assert.equal(weighed.countedQty, 3);
    assert.equal(weighed.quality, "WEIGHED");
    const line = await prisma.stockTakeLine.findUnique({ where: { id: weighed.lineId } });
    const snapshot = parseWeightJson(line?.weightJson);
    assert.equal(snapshot?.fullWeightG, 1650);
    assert.equal(snapshot?.bottles[0]?.weightG, 1050);
    assert.equal(snapshot?.bottles[0]?.remainingMl, 400);
    const stockMid = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: aperol.id } },
    });
    assert.equal(stockMid?.quantity, 4);
    pass("21 no stock update before submission");

    await prisma.inventoryItem.update({
      where: { id: aperol.id },
      data: { fullBottleWeightG: 9999, emptyBottleWeightG: 100 },
    });
    const afterCalibrationChange = await prisma.stockTakeLine.findUnique({
      where: { id: weighed.lineId },
    });
    assert.equal(parseWeightJson(afterCalibrationChange?.weightJson)?.fullWeightG, 1650);

    const legacy = await makeItem("SW Legacy", "unit");
    await prisma.outletStock.create({
      data: { outletId, itemId: legacy.id, quantity: 4, unitPrice: 4 },
    });
    const legacyLine = await prisma.stockTakeLine.create({
      data: {
        stockTakeId: take.id,
        itemId: legacy.id,
        countedQty: 4,
        previousQty: 4,
        unitPrice: 4,
        previousPrice: 4,
        source: "MANUAL",
      },
    });
    const v2 = await makeItem("SW V2", "L", { countMethod: "LIQUID" });
    await prisma.outletStock.create({
      data: { outletId, itemId: v2.id, quantity: 1, unitPrice: 4 },
    });
    await recordStockCount({
      user: superActor,
      stockTakeId: take.id,
      itemId: v2.id,
      request: { method: "LIQUID", fullCount: 1, size: 1, sizeUnit: "L", opened: [] },
    });

    await submitStockTake(take.id, { updatePrices: false });
    const aperolStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: aperol.id } },
    });
    const legacyStock = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: legacy.id } },
    });
    assert.equal(aperolStock?.quantity, 3);
    assert.equal(legacyStock?.quantity, 4);
    const legacyAfter = await prisma.stockTakeLine.findUnique({ where: { id: legacyLine.id } });
    assert.equal(legacyAfter?.countMethod, null);
    assert.equal(legacyAfter?.weightJson, null);
    const move = await prisma.stockMovement.findFirst({
      where: { itemId: aperol.id, referenceId: weighed.lineId },
    });
    assert.equal(move?.movementType, STOCK_MOVEMENT_TYPE.STOCK_TAKE_ADJUSTMENT);
    assert.equal(move?.quantityBefore, 4);
    assert.equal(move?.quantityChange, -1);
    assert.equal(move?.quantityAfter, 3);
    pass("20 historical measurement compatibility");
    pass("22 correct stock update after submission");

    await assert.rejects(() => submitStockTake(take.id), /already been submitted/);
    const afterSecond = await prisma.outletStock.findUnique({
      where: { outletId_itemId: { outletId, itemId: aperol.id } },
    });
    const moves = await prisma.stockMovement.count({ where: { itemId: aperol.id } });
    assert.equal(afterSecond?.quantity, 3);
    assert.equal(moves, 1);
    const filed = await prisma.stockTake.findUnique({ where: { id: take.id } });
    assert.equal(filed?.status, STOCK_TAKE_STATUS.SUBMITTED);
    pass("23 duplicate submission prevention");

    const blocked = await prisma.stockTake.create({
      data: { reference: `SW-BLOCK-${stamp}`, outletId, userId: superUser.id, area: "BAR" },
    });
    stockTakeIds.push(blocked.id);
    await assert.rejects(
      () =>
        recordStockCount({
          user: actor(outletAdmin),
          stockTakeId: blocked.id,
          itemId: aperol.id,
          request: {
            method: "WEIGHT",
            fullCount: 1,
            size: 1,
            sizeUnit: "L",
            weight: { kind: "LIQUID", emptyWeightG: 650, fullWeightG: 1650, bottles: [] },
          },
        }),
      (error: unknown) => error instanceof StockCountError,
    );
    pass("24 server-side outlet authorization");

    console.log("\nAll stock weight tests passed.");
  } finally {
    await prisma.stockMovement.deleteMany({ where: { itemId: { in: createdItemIds } } });
    await prisma.activityLog.deleteMany({ where: { detail: { contains: `SW-${stamp}` } } });
    await prisma.activityLog.deleteMany({ where: { detail: { contains: `SW-BLOCK-${stamp}` } } });
    await prisma.priceHistory.deleteMany({ where: { itemId: { in: createdItemIds } } });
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
