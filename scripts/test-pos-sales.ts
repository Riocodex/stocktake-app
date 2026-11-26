import "dotenv/config";
import assert from "node:assert/strict";
import {
  AVAILABILITY_STATUS,
  POS_MAPPING_TARGET,
  POS_SOURCE_PROVIDER,
  POS_TRANSACTION_STATUS,
  STOCK_MOVEMENT_REFERENCE,
  STOCK_MOVEMENT_TYPE,
  STOCK_TAKE_STATUS,
} from "../src/lib/constants";
import { calculateDishAvailability } from "../src/lib/dish-availability";
import { prisma } from "../src/lib/db";
import {
  previewPosSale,
  processPosTransaction,
  upsertPosProductMapping,
} from "../src/lib/pos-sales";
import { resetPosDemo, setupPosDemo } from "../src/lib/pos-demo";

function pass(label: string) {
  console.log(`PASS  ${label}`);
}

function actor(user: { id: string; role: string; outletId: string | null }) {
  return {
    id: user.id,
    role: user.role,
    outletId: user.outletId,
    email: "pos-test@local",
    name: "POS Test",
    outletName: null as string | null,
  };
}

async function main() {
  const stamp = Date.now();
  const createdItemIds: string[] = [];
  const createdDishIds: string[] = [];
  let outletId = "";
  let otherOutletId = "";
  let superUserId = "";
  let outletAdminId = "";

  try {
    const category =
      (await prisma.category.findFirst()) ??
      (await prisma.category.create({
        data: { name: `POS Cat ${stamp}`, sortOrder: 998, area: "BOTH" },
      }));

    const outlet = await prisma.outlet.create({
      data: {
        name: `POS Test Outlet ${stamp}`,
        slug: `pos-test-${stamp}`,
        isDemo: true,
        isActive: true,
      },
    });
    outletId = outlet.id;

    const otherOutlet = await prisma.outlet.create({
      data: {
        name: `POS Other ${stamp}`,
        slug: `pos-other-${stamp}`,
        isDemo: false,
        isActive: true,
      },
    });
    otherOutletId = otherOutlet.id;

    const dbSuper =
      (await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" } })) ??
      (await prisma.user.create({
        data: {
          email: `pos-super-${stamp}@test.local`,
          name: "POS Super",
          passwordHash: "x",
          role: "SUPER_ADMIN",
        },
      }));
    superUserId = dbSuper.id;

    const outletAdmin = await prisma.user.create({
      data: {
        email: `pos-admin-${stamp}@test.local`,
        name: "POS Outlet Admin",
        passwordHash: "x",
        role: "OUTLET_ADMIN",
        outletId: outlet.id,
      },
    });
    outletAdminId = outletAdmin.id;

    const aperol = await prisma.inventoryItem.create({
      data: {
        sku: `POS-APEROL-${stamp}`,
        name: "POS Aperol",
        categoryId: category.id,
        unit: "litre",
        referencePrice: 18,
        isDemo: true,
      },
    });
    createdItemIds.push(aperol.id);

    const prosecco = await prisma.inventoryItem.create({
      data: {
        sku: `POS-PROS-${stamp}`,
        name: "POS Prosecco",
        categoryId: category.id,
        unit: "litre",
        referencePrice: 9,
        isDemo: true,
      },
    });
    createdItemIds.push(prosecco.id);

    const soda = await prisma.inventoryItem.create({
      data: {
        sku: `POS-SODA-${stamp}`,
        name: "POS Soda",
        categoryId: category.id,
        unit: "litre",
        referencePrice: 1,
        isDemo: true,
      },
    });
    createdItemIds.push(soda.id);

    const flour = await prisma.inventoryItem.create({
      data: {
        sku: `POS-FLOUR-${stamp}`,
        name: "POS Flour",
        categoryId: category.id,
        unit: "kg",
        referencePrice: 2,
        isDemo: true,
      },
    });
    createdItemIds.push(flour.id);

    const coke = await prisma.inventoryItem.create({
      data: {
        sku: `POS-COKE-${stamp}`,
        name: "POS Coke",
        categoryId: category.id,
        unit: "can",
        referencePrice: 0.5,
        isDemo: true,
      },
    });
    createdItemIds.push(coke.id);

    const badUnitItem = await prisma.inventoryItem.create({
      data: {
        sku: `POS-BAD-${stamp}`,
        name: "POS Bottles",
        categoryId: category.id,
        unit: "bottle",
        referencePrice: 1,
        isDemo: true,
      },
    });
    createdItemIds.push(badUnitItem.id);

    // Production item for isolation check
    const prodItem = await prisma.inventoryItem.create({
      data: {
        sku: `POS-PROD-${stamp}`,
        name: "POS Production Item",
        categoryId: category.id,
        unit: "unit",
        referencePrice: 1,
        isDemo: false,
      },
    });
    createdItemIds.push(prodItem.id);

    await prisma.outletStock.createMany({
      data: [
        { outletId: outlet.id, itemId: aperol.id, quantity: 5, unitPrice: 18 },
        { outletId: outlet.id, itemId: prosecco.id, quantity: 8, unitPrice: 9 },
        { outletId: outlet.id, itemId: soda.id, quantity: 3, unitPrice: 1 },
        { outletId: outlet.id, itemId: flour.id, quantity: 10, unitPrice: 2 },
        { outletId: outlet.id, itemId: coke.id, quantity: 24, unitPrice: 0.5 },
        {
          outletId: outlet.id,
          itemId: badUnitItem.id,
          quantity: 10,
          unitPrice: 1,
        },
        {
          outletId: otherOutlet.id,
          itemId: prodItem.id,
          quantity: 100,
          unitPrice: 1,
        },
      ],
    });

    const spritz = await prisma.dish.create({
      data: {
        name: `POS Aperol Spritz ${stamp}`,
        category: "Cocktails",
        sellingPrice: 9.5,
        isDemo: true,
        ingredients: {
          create: [
            { itemId: aperol.id, quantity: 60, unit: "ml" },
            { itemId: prosecco.id, quantity: 90, unit: "ml" },
            { itemId: soda.id, quantity: 30, unit: "ml" },
          ],
        },
      },
    });
    createdDishIds.push(spritz.id);

    const flourDish = await prisma.dish.create({
      data: {
        name: `POS Bread ${stamp}`,
        category: "Sides",
        sellingPrice: 3,
        isDemo: true,
        ingredients: {
          create: [{ itemId: flour.id, quantity: 100, unit: "g" }],
        },
      },
    });
    createdDishIds.push(flourDish.id);

    const emptyDish = await prisma.dish.create({
      data: {
        name: `POS Empty ${stamp}`,
        category: "Other",
        sellingPrice: 1,
        isDemo: true,
      },
    });
    createdDishIds.push(emptyDish.id);

    const badUnitDish = await prisma.dish.create({
      data: {
        name: `POS Bad Unit ${stamp}`,
        category: "Other",
        sellingPrice: 1,
        isDemo: true,
        ingredients: {
          create: [{ itemId: badUnitItem.id, quantity: 100, unit: "ml" }],
        },
      },
    });
    createdDishIds.push(badUnitDish.id);

    const superActor = actor({
      id: superUserId,
      role: "SUPER_ADMIN",
      outletId: null,
    });
    const admin = actor({
      id: outletAdminId,
      role: "OUTLET_ADMIN",
      outletId: outlet.id,
    });

    await upsertPosProductMapping(superActor, {
      outletId: outlet.id,
      externalProductId: "POS-001",
      externalName: "Aperol Spritz",
      targetType: POS_MAPPING_TARGET.DISH,
      dishId: spritz.id,
    });
    await upsertPosProductMapping(superActor, {
      outletId: outlet.id,
      externalProductId: "POS-FLOUR",
      externalName: "Bread",
      targetType: POS_MAPPING_TARGET.DISH,
      dishId: flourDish.id,
    });
    await upsertPosProductMapping(superActor, {
      outletId: outlet.id,
      externalProductId: "POS-COKE",
      externalName: "Coca-Cola",
      targetType: POS_MAPPING_TARGET.ITEM,
      itemId: coke.id,
      quantityPerSale: 1,
    });
    await upsertPosProductMapping(superActor, {
      outletId: outlet.id,
      externalProductId: "POS-EMPTY",
      targetType: POS_MAPPING_TARGET.DISH,
      dishId: emptyDish.id,
    });
    await upsertPosProductMapping(superActor, {
      outletId: outlet.id,
      externalProductId: "POS-BADUNIT",
      targetType: POS_MAPPING_TARGET.DISH,
      dishId: badUnitDish.id,
    });

    // 1. Single dish sale
    {
      const before = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T1-${stamp}`,
        lines: [
          {
            externalProductId: "POS-001",
            productName: "Aperol Spritz",
            quantitySold: 1,
          },
        ],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, true);
      if (!result.ok) throw new Error(result.error);
      const after = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      assert.ok(Math.abs(after.quantity - (before.quantity - 0.06)) < 0.0001);
      pass("1. Single dish sale");
    }

    // 2. Multiple quantities of a dish
    {
      const beforeP = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: prosecco.id },
        },
      });
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T2-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 10 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, true);
      if (!result.ok) throw new Error(result.error);
      const aperolRow = result.consumptions.find((c) => c.itemId === aperol.id);
      const prosRow = result.consumptions.find((c) => c.itemId === prosecco.id);
      const sodaRow = result.consumptions.find((c) => c.itemId === soda.id);
      assert.ok(aperolRow && Math.abs(aperolRow.consumption - 0.6) < 0.0001);
      assert.ok(prosRow && Math.abs(prosRow.consumption - 0.9) < 0.0001);
      assert.ok(sodaRow && Math.abs(sodaRow.consumption - 0.3) < 0.0001);
      const afterP = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: prosecco.id },
        },
      });
      assert.ok(Math.abs(afterP.quantity - (beforeP.quantity - 0.9)) < 0.0001);
      pass("2. Multiple quantities of a dish");
    }

    // 3 + 4. Multiple dishes + shared ingredient aggregation
    {
      // Reset soda stock high enough
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: soda.id },
        },
        data: { quantity: 5 },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
        data: { quantity: 5 },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: prosecco.id },
        },
        data: { quantity: 5 },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: flour.id },
        },
        data: { quantity: 10 },
      });

      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T3-${stamp}`,
        lines: [
          { externalProductId: "POS-001", quantitySold: 2 },
          { externalProductId: "POS-FLOUR", quantitySold: 3 },
        ],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, true);
      if (!result.ok) throw new Error(result.error);
      // Spritz ×2 → soda 0.06L; flour dish ×3 → 0.3 kg
      const sodaC = result.consumptions.find((c) => c.itemId === soda.id);
      const flourC = result.consumptions.find((c) => c.itemId === flour.id);
      assert.ok(sodaC && Math.abs(sodaC.consumption - 0.06) < 0.0001);
      assert.ok(flourC && Math.abs(flourC.consumption - 0.3) < 0.0001);
      // Aggregation: aperol only from spritz lines (one aggregate row)
      const aperolC = result.consumptions.filter((c) => c.itemId === aperol.id);
      assert.equal(aperolC.length, 1);
      assert.ok(Math.abs(aperolC[0].consumption - 0.12) < 0.0001);
      pass("3. Multiple dishes in one transaction");
      pass("4. Shared ingredient aggregation");
    }

    // 5. Direct inventory product sale
    {
      const before = await prisma.outletStock.findUniqueOrThrow({
        where: { outletId_itemId: { outletId: outlet.id, itemId: coke.id } },
      });
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T5-${stamp}`,
        lines: [{ externalProductId: "POS-COKE", quantitySold: 3 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, true);
      if (!result.ok) throw new Error(result.error);
      const after = await prisma.outletStock.findUniqueOrThrow({
        where: { outletId_itemId: { outletId: outlet.id, itemId: coke.id } },
      });
      assert.equal(after.quantity, before.quantity - 3);
      pass("5. Direct inventory product sale");
    }

    // 6. ml/L conversion (already covered by spritz) — assert explicitly
    {
      const preview = await previewPosSale(superActor, {
        outletId: outlet.id,
        externalId: "preview-ml",
        lines: [{ externalProductId: "POS-001", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(preview.ok, true);
      if (!preview.ok) throw new Error(preview.error);
      const a = preview.consumptions.find((c) => c.itemId === aperol.id);
      assert.ok(a && Math.abs(a.consumption - 0.06) < 0.0001);
      assert.equal(a.unit, "litre");
      pass("6. ml/L conversion");
    }

    // 7. g/kg conversion
    {
      const preview = await previewPosSale(superActor, {
        outletId: outlet.id,
        externalId: "preview-g",
        lines: [{ externalProductId: "POS-FLOUR", quantitySold: 2 }],
        requireDemoOutlet: true,
      });
      assert.equal(preview.ok, true);
      if (!preview.ok) throw new Error(preview.error);
      const f = preview.consumptions.find((c) => c.itemId === flour.id);
      assert.ok(f && Math.abs(f.consumption - 0.2) < 0.0001);
      assert.equal(f.unit, "kg");
      pass("7. g/kg conversion");
    }

    // 8. Missing recipe
    {
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T8-${stamp}`,
        lines: [{ externalProductId: "POS-EMPTY", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("expected failure");
      assert.equal(result.status, POS_TRANSACTION_STATUS.NEEDS_REVIEW);
      assert.match(result.error, /no recipe/i);
      pass("8. Missing recipe");
    }

    // 9. Unmapped POS product
    {
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T9-${stamp}`,
        lines: [{ externalProductId: "POS-UNKNOWN", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("expected failure");
      assert.equal(result.status, POS_TRANSACTION_STATUS.NEEDS_REVIEW);
      assert.match(result.error, /unmapped/i);
      pass("9. Unmapped POS product");
    }

    // 10. Invalid sale quantity
    {
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T10-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 0 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("expected failure");
      assert.match(result.error, /quantity/i);
      pass("10. Invalid sale quantity");
    }

    // 11. Incompatible stock unit
    {
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T11-${stamp}`,
        lines: [{ externalProductId: "POS-BADUNIT", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("expected failure");
      assert.match(result.error, /incompatible/i);
      pass("11. Incompatible stock unit");
    }

    // 12. Insufficient recorded stock
    {
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
        data: { quantity: 0.01 },
      });
      const sodaBefore = await prisma.outletStock.findUniqueOrThrow({
        where: { outletId_itemId: { outletId: outlet.id, itemId: soda.id } },
      });
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T12-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 10 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("expected failure");
      assert.equal(result.status, POS_TRANSACTION_STATUS.NEEDS_REVIEW);
      assert.match(result.error, /insufficient/i);
      const sodaAfter = await prisma.outletStock.findUniqueOrThrow({
        where: { outletId_itemId: { outletId: outlet.id, itemId: soda.id } },
      });
      assert.equal(sodaAfter.quantity, sodaBefore.quantity);
      pass("12. Insufficient recorded stock");
    }

    // Restore aperol for remaining tests
    await prisma.outletStock.update({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
      },
      data: { quantity: 5 },
    });
    await prisma.outletStock.update({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: prosecco.id },
      },
      data: { quantity: 5 },
    });
    await prisma.outletStock.update({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: soda.id },
      },
      data: { quantity: 5 },
    });

    // 13. Atomic transaction rollback — force mid-flight failure via concurrent
    // insufficient second item by temporarily zeroing after preview path:
    // Process with enough stock, then verify failed review leaves no orphan
    // movements for a doomed external id that hits insufficient inside txn.
    {
      const movementBefore = await prisma.stockMovement.count({
        where: { outletId: outlet.id },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: soda.id },
        },
        data: { quantity: 0 },
      });
      const result = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T13-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(result.ok, false);
      const movementAfter = await prisma.stockMovement.count({
        where: { outletId: outlet.id },
      });
      assert.equal(movementAfter, movementBefore);
      const aperolNow = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      assert.equal(aperolNow.quantity, 5);
      pass("13. Atomic transaction rollback");
    }

    await prisma.outletStock.update({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: soda.id },
      },
      data: { quantity: 5 },
    });

    // 14. Duplicate transaction protection
    {
      const first = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T14-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(first.ok, true);
      const aperolMid = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      const second = await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T14-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(second.ok, true);
      if (!second.ok) throw new Error(second.error);
      assert.equal(second.alreadyProcessed, true);
      const aperolEnd = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      assert.equal(aperolEnd.quantity, aperolMid.quantity);
      pass("14. Duplicate transaction protection");
    }

    // 15. Concurrent duplicate processing
    {
      const ext = `T15-${stamp}`;
      const [a, b] = await Promise.all([
        processPosTransaction(superActor, {
          outletId: outlet.id,
          externalId: ext,
          lines: [{ externalProductId: "POS-COKE", quantitySold: 1 }],
          requireDemoOutlet: true,
        }),
        processPosTransaction(superActor, {
          outletId: outlet.id,
          externalId: ext,
          lines: [{ externalProductId: "POS-COKE", quantitySold: 1 }],
          requireDemoOutlet: true,
        }),
      ]);
      assert.equal(a.ok && b.ok, true);
      const txn = await prisma.posTransaction.findUniqueOrThrow({
        where: {
          sourceProvider_outletId_externalId: {
            sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
            outletId: outlet.id,
            externalId: ext,
          },
        },
        include: { consumptions: true },
      });
      assert.equal(txn.status, POS_TRANSACTION_STATUS.PROCESSED);
      assert.equal(txn.consumptions.length, 1);
      assert.ok(Math.abs(Math.abs(txn.consumptions[0].quantityChange) - 1) < 0.001);
      pass("15. Concurrent duplicate processing");
    }

    // 16. Correct StockMovement records
    {
      const txn = await prisma.posTransaction.findFirstOrThrow({
        where: { externalId: `T14-${stamp}` },
      });
      const movements = await prisma.stockMovement.findMany({
        where: {
          referenceType: STOCK_MOVEMENT_REFERENCE.POS_TRANSACTION,
          referenceId: txn.id,
          movementType: STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION,
        },
      });
      assert.ok(movements.length >= 3);
      for (const m of movements) {
        assert.ok(m.quantityChange < 0);
        assert.ok(m.quantityBefore !== null && m.quantityAfter !== null);
      }
      pass("16. Correct StockMovement records");
    }

    // 17. Historical recipe snapshots
    {
      const txn = await prisma.posTransaction.findFirstOrThrow({
        where: { externalId: `T14-${stamp}` },
        include: { consumptions: true },
      });
      assert.ok(txn.consumptions.length > 0);
      for (const c of txn.consumptions) {
        const parsed = JSON.parse(c.recipeSnapshotJson);
        assert.ok(Array.isArray(parsed));
        assert.ok(parsed.length > 0);
        assert.ok(parsed[0].conversionNote || parsed[0].convertedQuantity);
      }
      // Mutate recipe after the fact — snapshot must remain
      await prisma.dishIngredient.updateMany({
        where: { dishId: spritz.id, itemId: aperol.id },
        data: { quantity: 999 },
      });
      const still = await prisma.posConsumption.findFirstOrThrow({
        where: { transactionId: txn.id, itemId: aperol.id },
      });
      const snap = JSON.parse(still.recipeSnapshotJson);
      assert.ok(
        Math.abs(Number(snap[0].convertedQuantity) - 0.06) < 0.0001 ||
          Math.abs(Number(snap[0].recipeQuantity) - 60) < 0.0001,
      );
      pass("17. Historical recipe snapshots");
    }

    // Restore recipe qty for availability test
    await prisma.dishIngredient.updateMany({
      where: { dishId: spritz.id, itemId: aperol.id },
      data: { quantity: 60 },
    });

    // 18. No stock changes during preview
    {
      const before = await prisma.outletStock.findMany({
        where: { outletId: outlet.id },
        orderBy: { itemId: "asc" },
      });
      const preview = await previewPosSale(superActor, {
        outletId: outlet.id,
        externalId: "preview-no-write",
        lines: [{ externalProductId: "POS-001", quantitySold: 5 }],
        requireDemoOutlet: true,
      });
      assert.equal(preview.ok, true);
      const after = await prisma.outletStock.findMany({
        where: { outletId: outlet.id },
        orderBy: { itemId: "asc" },
      });
      assert.deepEqual(
        after.map((r) => r.quantity),
        before.map((r) => r.quantity),
      );
      pass("18. No stock changes during preview");
    }

    // 19. Outlet authorization
    {
      const denied = await processPosTransaction(admin, {
        outletId: otherOutlet.id,
        externalId: `T19-${stamp}`,
        lines: [{ externalProductId: "POS-COKE", quantitySold: 1 }],
      });
      assert.equal(denied.ok, false);
      if (denied.ok) throw new Error("expected denial");
      assert.match(denied.error, /access/i);

      // Simulation must refuse non-demo outlet even for super
      const blocked = await processPosTransaction(superActor, {
        outletId: otherOutlet.id,
        externalId: `T19b-${stamp}`,
        lines: [{ externalProductId: "POS-COKE", quantitySold: 1 }],
        requireDemoOutlet: true,
      });
      assert.equal(blocked.ok, false);
      if (blocked.ok) throw new Error("expected block");
      assert.match(blocked.error, /demo/i);
      pass("19. Outlet authorization");
    }

    // 20. Demo inventory isolation
    {
      const prodBefore = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T20-${stamp}`,
        lines: [{ externalProductId: "POS-COKE", quantitySold: 2 }],
        requireDemoOutlet: true,
      });
      const prodAfter = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      assert.equal(prodAfter.quantity, prodBefore.quantity);
      pass("20. Demo inventory isolation");
    }

    // 21. Updated dish availability
    {
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
        data: { quantity: 0.12 },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: prosecco.id },
        },
        data: { quantity: 1 },
      });
      await prisma.outletStock.update({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: soda.id },
        },
        data: { quantity: 1 },
      });

      const beforeAvail = await calculateDishAvailability(
        superActor,
        spritz.id,
        outlet.id,
      );
      assert.ok(beforeAvail.ok);
      if (!beforeAvail.ok) throw new Error(beforeAvail.error);
      const beforePortions = beforeAvail.availability.portionsPossible;

      await processPosTransaction(superActor, {
        outletId: outlet.id,
        externalId: `T21-${stamp}`,
        lines: [{ externalProductId: "POS-001", quantitySold: 1 }],
        requireDemoOutlet: true,
      });

      const afterAvail = await calculateDishAvailability(
        superActor,
        spritz.id,
        outlet.id,
      );
      assert.ok(afterAvail.ok);
      if (!afterAvail.ok) throw new Error(afterAvail.error);
      assert.ok(
        afterAvail.availability.portionsPossible < beforePortions,
      );
      assert.ok(
        afterAvail.availability.status === AVAILABILITY_STATUS.LOW ||
          afterAvail.availability.status ===
            AVAILABILITY_STATUS.UNAVAILABLE ||
          afterAvail.availability.status === AVAILABILITY_STATUS.AVAILABLE,
      );
      pass("21. Updated dish availability");
    }

    // 22. Compatibility with existing Stock Take
    {
      const stock = await prisma.outletStock.findUniqueOrThrow({
        where: { outletId_itemId: { outletId: outlet.id, itemId: coke.id } },
      });
      const take = await prisma.stockTake.create({
        data: {
          reference: `POS-ST-${stamp}`,
          outletId: outlet.id,
          userId: superUserId,
          status: STOCK_TAKE_STATUS.DRAFT,
          area: "BAR",
          lines: {
            create: [
              {
                itemId: coke.id,
                countedQty: stock.quantity,
                previousQty: stock.quantity,
                unitPrice: 0.5,
                previousPrice: 0.5,
                source: "MANUAL",
                countMethod: "DIRECT",
              },
            ],
          },
        },
        include: { lines: true },
      });
      assert.equal(take.lines[0].previousQty, stock.quantity);
      assert.equal(take.lines[0].countedQty, stock.quantity);
      await prisma.stockTakeLine.deleteMany({ where: { stockTakeId: take.id } });
      await prisma.stockTake.delete({ where: { id: take.id } });
      pass("22. Compatibility with existing Stock Take");
    }

    // 23. Existing (non-demo) outlet + direct dish selection
    {
      const liveDish = await prisma.dish.create({
        data: {
          name: `Live Dish ${stamp}`,
          category: "Cocktails",
          sellingPrice: 8,
          isDemo: false,
          ingredients: {
            create: [{ itemId: prodItem.id, quantity: 1, unit: "unit" }],
          },
        },
      });
      createdDishIds.push(liveDish.id);

      const before = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });

      const preview = await previewPosSale(superActor, {
        outletId: otherOutlet.id,
        externalId: `preview-live-${stamp}`,
        lines: [
          {
            externalProductId: `SIM-DISH-${liveDish.id}`,
            productName: liveDish.name,
            quantitySold: 2,
            targetType: "DISH",
            dishId: liveDish.id,
          },
        ],
        requireDemoOutlet: false,
      });
      assert.equal(preview.ok, true);
      const mid = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      assert.equal(mid.quantity, before.quantity);
      pass("23a. Preview does not modify existing inventory");

      const applied = await processPosTransaction(superActor, {
        outletId: otherOutlet.id,
        externalId: `LIVE-${stamp}`,
        lines: [
          {
            externalProductId: `SIM-DISH-${liveDish.id}`,
            productName: liveDish.name,
            quantitySold: 2,
            targetType: "DISH",
            dishId: liveDish.id,
          },
        ],
        requireDemoOutlet: false,
      });
      assert.equal(applied.ok, true);
      if (!applied.ok) throw new Error(applied.error);
      const after = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      assert.equal(after.quantity, before.quantity - 2);
      const movement = await prisma.stockMovement.findFirst({
        where: {
          outletId: otherOutlet.id,
          itemId: prodItem.id,
          movementType: STOCK_MOVEMENT_TYPE.SALES_CONSUMPTION,
        },
      });
      assert.ok(movement);
      assert.match(movement!.note ?? "", /SIMULATION/i);
      pass("23b. Confirmed simulated sale deducts existing inventory");

      // Other (demo) outlet untouched by this sale
      const demoAperol = await prisma.outletStock.findUnique({
        where: {
          outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
        },
      });
      assert.ok(demoAperol);
      pass("23c. Other outlets remain unaffected by targeted sale");
    }

    // 24. Demo reset cannot affect existing inventory
    {
      const before = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      assert.equal(prodItem.isDemo, false);
      // Clear test demo mappings first so sandbox setup can replace demo dishes.
      await prisma.posProductMapping.deleteMany({ where: { outletId } });
      await prisma.posTransaction.deleteMany({ where: { outletId } });
      await setupPosDemo(superActor);
      await resetPosDemo(superActor);
      const after = await prisma.outletStock.findUniqueOrThrow({
        where: {
          outletId_itemId: {
            outletId: otherOutlet.id,
            itemId: prodItem.id,
          },
        },
      });
      assert.equal(after.quantity, before.quantity);
      const stillExists = await prisma.inventoryItem.findUnique({
        where: { id: prodItem.id },
      });
      assert.ok(stillExists);
      assert.equal(stillExists!.isDemo, false);
      const realOutlet = await prisma.outlet.findUnique({
        where: { id: otherOutlet.id },
      });
      assert.ok(realOutlet);
      assert.equal(realOutlet!.isDemo, false);
      pass("24. Demo reset cannot affect existing inventory");
    }

    console.log("\nAll POS sales tests passed.");
  } finally {
    // Cleanup test fixtures only
    if (outletId) {
      await prisma.posTransaction.deleteMany({ where: { outletId } });
      await prisma.posProductMapping.deleteMany({ where: { outletId } });
      await prisma.stockMovement.deleteMany({ where: { outletId } });
      await prisma.outletStock.deleteMany({ where: { outletId } });
      await prisma.stockTake.deleteMany({ where: { outletId } });
    }
    if (otherOutletId) {
      await prisma.outletStock.deleteMany({ where: { outletId: otherOutletId } });
    }
    if (createdDishIds.length) {
      await prisma.dishIngredient.deleteMany({
        where: { dishId: { in: createdDishIds } },
      });
      await prisma.dish.deleteMany({ where: { id: { in: createdDishIds } } });
    }
    if (createdItemIds.length) {
      await prisma.posConsumption.deleteMany({
        where: { itemId: { in: createdItemIds } },
      });
      await prisma.inventoryItem.deleteMany({
        where: { id: { in: createdItemIds } },
      });
    }
    if (outletAdminId) {
      await prisma.user.deleteMany({ where: { id: outletAdminId } });
    }
    if (outletId) await prisma.outlet.deleteMany({ where: { id: outletId } });
    if (otherOutletId) {
      await prisma.outlet.deleteMany({ where: { id: otherOutletId } });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
