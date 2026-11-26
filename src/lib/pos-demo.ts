import {
  POS_DEMO_OUTLET_SLUG,
  POS_MAPPING_TARGET,
  POS_SOURCE_PROVIDER,
  ROLES,
} from "@/lib/constants";
import { prisma } from "@/lib/db";

export type PosDemoActor = {
  id: string;
  role: string;
  outletId: string | null;
};

function requireSuper(user: PosDemoActor) {
  if (user.role !== ROLES.SUPER_ADMIN) {
    throw new Error("Only a super admin can set up or reset the POS demo.");
  }
}

type DemoItemDef = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  referencePrice: number;
  stockQty: number;
  supplierPackQty?: number;
};

type DemoDishDef = {
  posId: string;
  name: string;
  category: string;
  sellingPrice: number;
  ingredients: Array<{ itemSku: string; quantity: number; unit: string }>;
};

type DemoDirectDef = {
  posId: string;
  itemSku: string;
  externalName: string;
  quantityPerSale: number;
};

const DEMO_ITEMS: DemoItemDef[] = [
  // Bar / cocktail
  // €12/L illustrative cost for the reconciliation shortage demo (€3.60 on 0.3L).
  { sku: "DEMO-APEROL", name: "Demo Aperol", category: "Spirits", unit: "litre", referencePrice: 12, stockQty: 5 },
  { sku: "DEMO-PROSECCO", name: "Demo Prosecco", category: "Wine & Beer", unit: "litre", referencePrice: 9, stockQty: 8 },
  { sku: "DEMO-SODA", name: "Demo Soda Water", category: "Soft Drinks", unit: "litre", referencePrice: 1.2, stockQty: 3 },
  { sku: "DEMO-RUM", name: "Demo White Rum", category: "Spirits", unit: "litre", referencePrice: 16, stockQty: 4 },
  { sku: "DEMO-MINT", name: "Demo Fresh Mint", category: "Fruit & Veg", unit: "g", referencePrice: 0.02, stockQty: 500 },
  { sku: "DEMO-LIME", name: "Demo Limes", category: "Fruit & Veg", unit: "unit", referencePrice: 0.4, stockQty: 40 },
  { sku: "DEMO-SUGAR-SYRUP", name: "Demo Sugar Syrup", category: "Dry Goods", unit: "litre", referencePrice: 3, stockQty: 2 },
  { sku: "DEMO-ICE", name: "Demo Ice Cubes", category: "Soft Drinks", unit: "kg", referencePrice: 0.5, stockQty: 20 },
  // Coffee
  { sku: "DEMO-ESPRESSO-BEANS", name: "Demo Espresso Beans", category: "Coffee & Tea", unit: "kg", referencePrice: 22, stockQty: 3 },
  { sku: "DEMO-MILK", name: "Demo Whole Milk", category: "Dairy & Alternatives", unit: "litre", referencePrice: 1.4, stockQty: 12 },
  { sku: "DEMO-OAT-MILK", name: "Demo Oat Milk", category: "Dairy & Alternatives", unit: "litre", referencePrice: 2.2, stockQty: 6 },
  // Kitchen
  { sku: "DEMO-BUN", name: "Demo Burger Bun", category: "Bakery", unit: "unit", referencePrice: 0.45, stockQty: 40 },
  { sku: "DEMO-CHICKEN-PATTY", name: "Demo Chicken Patty", category: "Dry Goods", unit: "unit", referencePrice: 1.8, stockQty: 30 },
  { sku: "DEMO-LETTUCE", name: "Demo Lettuce", category: "Fruit & Veg", unit: "g", referencePrice: 0.008, stockQty: 2000 },
  { sku: "DEMO-TOMATO", name: "Demo Tomato", category: "Fruit & Veg", unit: "g", referencePrice: 0.006, stockQty: 3000 },
  { sku: "DEMO-MAYO", name: "Demo Mayonnaise", category: "Dry Goods", unit: "g", referencePrice: 0.01, stockQty: 1500 },
  { sku: "DEMO-PIZZA-DOUGH", name: "Demo Pizza Dough Ball", category: "Bakery", unit: "unit", referencePrice: 0.7, stockQty: 25 },
  { sku: "DEMO-MOZZARELLA", name: "Demo Mozzarella", category: "Dairy & Alternatives", unit: "kg", referencePrice: 8, stockQty: 4 },
  { sku: "DEMO-TOMATO-SAUCE", name: "Demo Tomato Sauce", category: "Dry Goods", unit: "litre", referencePrice: 3.5, stockQty: 5 },
  { sku: "DEMO-BASIL", name: "Demo Fresh Basil", category: "Fruit & Veg", unit: "g", referencePrice: 0.04, stockQty: 200 },
  { sku: "DEMO-CHICKEN-BREAST", name: "Demo Chicken Breast", category: "Dry Goods", unit: "kg", referencePrice: 9, stockQty: 5 },
  { sku: "DEMO-CAESAR-DRESSING", name: "Demo Caesar Dressing", category: "Dry Goods", unit: "litre", referencePrice: 4, stockQty: 2 },
  { sku: "DEMO-CROUTONS", name: "Demo Croutons", category: "Bakery", unit: "g", referencePrice: 0.01, stockQty: 800 },
  { sku: "DEMO-PARMESAN", name: "Demo Parmesan", category: "Dairy & Alternatives", unit: "g", referencePrice: 0.025, stockQty: 600 },
  // Direct-sold bottles
  { sku: "DEMO-COKE", name: "Demo Coca-Cola 330ml", category: "Soft Drinks", unit: "can", referencePrice: 0.55, stockQty: 48 },
  { sku: "DEMO-WATER", name: "Demo Still Water 500ml", category: "Soft Drinks", unit: "bottle", referencePrice: 0.35, stockQty: 60 },
];

const DEMO_DISHES: DemoDishDef[] = [
  {
    posId: "POS-001",
    name: "Demo Aperol Spritz",
    category: "Cocktails",
    sellingPrice: 9.5,
    ingredients: [
      { itemSku: "DEMO-APEROL", quantity: 60, unit: "ml" },
      { itemSku: "DEMO-PROSECCO", quantity: 90, unit: "ml" },
      { itemSku: "DEMO-SODA", quantity: 30, unit: "ml" },
    ],
  },
  {
    posId: "POS-002",
    name: "Demo Mojito",
    category: "Cocktails",
    sellingPrice: 10,
    ingredients: [
      { itemSku: "DEMO-RUM", quantity: 50, unit: "ml" },
      { itemSku: "DEMO-MINT", quantity: 8, unit: "g" },
      { itemSku: "DEMO-LIME", quantity: 1, unit: "unit" },
      { itemSku: "DEMO-SUGAR-SYRUP", quantity: 20, unit: "ml" },
      { itemSku: "DEMO-SODA", quantity: 60, unit: "ml" },
      { itemSku: "DEMO-ICE", quantity: 0.15, unit: "kg" },
    ],
  },
  {
    posId: "POS-003",
    name: "Demo Espresso",
    category: "Coffee",
    sellingPrice: 2.5,
    ingredients: [
      { itemSku: "DEMO-ESPRESSO-BEANS", quantity: 18, unit: "g" },
    ],
  },
  {
    posId: "POS-004",
    name: "Demo Cappuccino",
    category: "Coffee",
    sellingPrice: 3.8,
    ingredients: [
      { itemSku: "DEMO-ESPRESSO-BEANS", quantity: 18, unit: "g" },
      { itemSku: "DEMO-MILK", quantity: 150, unit: "ml" },
    ],
  },
  {
    posId: "POS-005",
    name: "Demo Iced Latte",
    category: "Coffee",
    sellingPrice: 4.5,
    ingredients: [
      { itemSku: "DEMO-ESPRESSO-BEANS", quantity: 18, unit: "g" },
      { itemSku: "DEMO-OAT-MILK", quantity: 200, unit: "ml" },
      { itemSku: "DEMO-ICE", quantity: 0.12, unit: "kg" },
    ],
  },
  {
    posId: "POS-006",
    name: "Demo Chicken Burger",
    category: "Burgers",
    sellingPrice: 12.5,
    ingredients: [
      { itemSku: "DEMO-BUN", quantity: 1, unit: "unit" },
      { itemSku: "DEMO-CHICKEN-PATTY", quantity: 1, unit: "unit" },
      { itemSku: "DEMO-LETTUCE", quantity: 30, unit: "g" },
      { itemSku: "DEMO-TOMATO", quantity: 40, unit: "g" },
      { itemSku: "DEMO-MAYO", quantity: 20, unit: "g" },
    ],
  },
  {
    posId: "POS-007",
    name: "Demo Margherita Pizza",
    category: "Mains",
    sellingPrice: 11,
    ingredients: [
      { itemSku: "DEMO-PIZZA-DOUGH", quantity: 1, unit: "unit" },
      { itemSku: "DEMO-TOMATO-SAUCE", quantity: 80, unit: "ml" },
      { itemSku: "DEMO-MOZZARELLA", quantity: 120, unit: "g" },
      { itemSku: "DEMO-BASIL", quantity: 4, unit: "g" },
    ],
  },
  {
    posId: "POS-008",
    name: "Demo Caesar Salad",
    category: "Salads",
    sellingPrice: 10.5,
    ingredients: [
      { itemSku: "DEMO-LETTUCE", quantity: 120, unit: "g" },
      { itemSku: "DEMO-CHICKEN-BREAST", quantity: 100, unit: "g" },
      { itemSku: "DEMO-CAESAR-DRESSING", quantity: 40, unit: "ml" },
      { itemSku: "DEMO-CROUTONS", quantity: 30, unit: "g" },
      { itemSku: "DEMO-PARMESAN", quantity: 15, unit: "g" },
    ],
  },
];

const DEMO_DIRECT: DemoDirectDef[] = [
  {
    posId: "POS-009",
    itemSku: "DEMO-COKE",
    externalName: "Coca-Cola 330ml",
    quantityPerSale: 1,
  },
  {
    posId: "POS-010",
    itemSku: "DEMO-WATER",
    externalName: "Bottled Water 500ml",
    quantityPerSale: 1,
  },
];

/**
 * Create or refresh the isolated POS demo environment.
 * Never touches non-demo outlets, items, or dishes.
 */
export async function setupPosDemo(user: PosDemoActor) {
  requireSuper(user);

  const categories = await prisma.category.findMany();
  const categoryByName = new Map(categories.map((c) => [c.name, c]));

  for (const name of [...new Set(DEMO_ITEMS.map((i) => i.category))]) {
    if (!categoryByName.has(name)) {
      const created = await prisma.category.create({
        data: {
          name,
          sortOrder: 900 + categoryByName.size,
          area: "BOTH",
        },
      });
      categoryByName.set(name, created);
    }
  }

  const outlet = await prisma.outlet.upsert({
    where: { slug: POS_DEMO_OUTLET_SLUG },
    create: {
      name: "POS Demo Outlet",
      slug: POS_DEMO_OUTLET_SLUG,
      address: "Demo only — fictional inventory",
      city: "Simulation",
      isActive: true,
      isDemo: true,
    },
    update: {
      name: "POS Demo Outlet",
      isActive: true,
      isDemo: true,
      address: "Demo only — fictional inventory",
    },
  });

  const itemIds: string[] = [];
  const itemBySku = new Map<string, { id: string; name: string }>();

  for (const def of DEMO_ITEMS) {
    const category = categoryByName.get(def.category);
    if (!category) throw new Error(`Missing category ${def.category}`);

    const item = await prisma.inventoryItem.upsert({
      where: { sku: def.sku },
      create: {
        sku: def.sku,
        name: def.name,
        categoryId: category.id,
        unit: def.unit,
        referencePrice: def.referencePrice,
        supplierPackQty: def.supplierPackQty ?? null,
        isActive: true,
        isDemo: true,
      },
      update: {
        name: def.name,
        categoryId: category.id,
        unit: def.unit,
        referencePrice: def.referencePrice,
        supplierPackQty: def.supplierPackQty ?? null,
        isActive: true,
        isDemo: true,
      },
    });
    itemIds.push(item.id);
    itemBySku.set(def.sku, { id: item.id, name: item.name });

    await prisma.outletStock.upsert({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: item.id },
      },
      create: {
        outletId: outlet.id,
        itemId: item.id,
        quantity: def.stockQty,
        unitPrice: def.referencePrice,
      },
      update: {
        quantity: def.stockQty,
        unitPrice: def.referencePrice,
      },
    });
  }

  // Clear prior demo dishes/mappings/transactions for a clean repeatable setup.
  const priorDemoDishes = await prisma.dish.findMany({
    where: { isDemo: true },
    select: { id: true },
  });
  const priorDishIds = priorDemoDishes.map((d) => d.id);

  await prisma.posProductMapping.deleteMany({
    where: {
      OR: [
        { outletId: outlet.id },
        ...(priorDishIds.length ? [{ dishId: { in: priorDishIds } }] : []),
        { item: { isDemo: true } },
      ],
    },
  });
  await prisma.posTransaction.deleteMany({
    where: { outletId: outlet.id },
  });
  await prisma.stockMovement.deleteMany({ where: { outletId: outlet.id } });
  await prisma.stockTake.deleteMany({ where: { outletId: outlet.id } });
  await prisma.wastage.deleteMany({ where: { outletId: outlet.id } });
  await prisma.delivery.deleteMany({ where: { outletId: outlet.id } });
  if (priorDishIds.length) {
    await prisma.dishIngredient.deleteMany({
      where: { dishId: { in: priorDishIds } },
    });
    await prisma.dish.deleteMany({ where: { id: { in: priorDishIds } } });
  }

  for (const dishDef of DEMO_DISHES) {
    const dish = await prisma.dish.create({
      data: {
        name: dishDef.name,
        category: dishDef.category,
        sellingPrice: dishDef.sellingPrice,
        description:
          "Illustrative POS demo recipe — not a verified restaurant recipe.",
        isActive: true,
        isDemo: true,
        ingredients: {
          create: dishDef.ingredients.map((ing) => {
            const item = itemBySku.get(ing.itemSku);
            if (!item) {
              throw new Error(`Missing demo item ${ing.itemSku}`);
            }
            return {
              itemId: item.id,
              quantity: ing.quantity,
              unit: ing.unit,
            };
          }),
        },
      },
    });

    await prisma.posProductMapping.create({
      data: {
        outletId: outlet.id,
        sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
        externalProductId: dishDef.posId,
        externalName: dishDef.name.replace(/^Demo /, ""),
        targetType: POS_MAPPING_TARGET.DISH,
        dishId: dish.id,
        quantityPerSale: 1,
        isActive: true,
      },
    });
  }

  for (const direct of DEMO_DIRECT) {
    const item = itemBySku.get(direct.itemSku);
    if (!item) throw new Error(`Missing demo item ${direct.itemSku}`);
    await prisma.posProductMapping.create({
      data: {
        outletId: outlet.id,
        sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
        externalProductId: direct.posId,
        externalName: direct.externalName,
        targetType: POS_MAPPING_TARGET.ITEM,
        itemId: item.id,
        quantityPerSale: direct.quantityPerSale,
        isActive: true,
      },
    });
  }

  // Reproducible reconciliation baseline: finalize an opening BAR stock take
  // for Demo Aperol at 5L so subsequent movements have a prior confirmed count.
  const aperol = itemBySku.get("DEMO-APEROL");
  if (aperol) {
    await prisma.outletStock.update({
      where: {
        outletId_itemId: { outletId: outlet.id, itemId: aperol.id },
      },
      data: { quantity: 5, unitPrice: 12 },
    });

    const year = new Date().getFullYear();
    const opening = await prisma.stockTake.create({
      data: {
        reference: `ST-${year}-DEMO-OPEN`,
        outletId: outlet.id,
        userId: user.id,
        area: "BAR",
        status: "SUBMITTED",
        submittedAt: new Date(Date.now() - 60_000),
        reconciliationAt: new Date(Date.now() - 60_000),
        note: "POS demo opening stock take (fictional).",
        lines: {
          create: {
            itemId: aperol.id,
            countedQty: 5,
            previousQty: 5,
            unitPrice: 12,
            previousPrice: 12,
            source: "MANUAL",
            countMethod: "DIRECT",
            measureQuality: "COUNTED",
            expectedQty: 5,
            recordedQtyAtCount: 5,
            varianceQty: 0,
            unitCostSnapshot: 12,
            financialVariance: 0,
            reconciliationStatus: "MATCHED",
            openingQty: 5,
            openingSource: "RECORDED_BASELINE",
            adjustedQty: 5,
            measuredAt: new Date(Date.now() - 60_000),
            measuredById: user.id,
          },
        },
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: user.id,
        outletId: outlet.id,
        action: "POS_DEMO_OPENING_STOCK_TAKE",
        detail: `${opening.reference} · Demo Aperol 5L opening baseline`,
      },
    });
  }

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      outletId: outlet.id,
      action: "POS_DEMO_SETUP",
      detail: `POS demo environment ready · ${DEMO_DISHES.length} dishes · ${DEMO_DIRECT.length} direct products · ${DEMO_ITEMS.length} ingredients · reconciliation baseline seeded`,
    },
  });

  return {
    ok: true as const,
    outletId: outlet.id,
    outletName: outlet.name,
    itemCount: DEMO_ITEMS.length,
    dishCount: DEMO_DISHES.length,
    directCount: DEMO_DIRECT.length,
  };
}

/**
 * Reset only the POS demo environment. Production outlets/items are untouched.
 */
export async function resetPosDemo(user: PosDemoActor) {
  requireSuper(user);

  const outlet = await prisma.outlet.findUnique({
    where: { slug: POS_DEMO_OUTLET_SLUG },
  });

  if (outlet) {
    if (!outlet.isDemo) {
      throw new Error(
        "Refusing to reset: outlet pos-demo is not marked as demo.",
      );
    }
    // Hard isolation: every delete is scoped to this demo outlet id only.
    await prisma.posTransaction.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.posProductMapping.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.stockMovement.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.outletStock.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.stockTake.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.wastage.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
    await prisma.delivery.deleteMany({
      where: { outletId: outlet.id, outlet: { isDemo: true } },
    });
  }

  const demoDishes = await prisma.dish.findMany({
    where: { isDemo: true },
    select: { id: true },
  });
  if (demoDishes.length) {
    const ids = demoDishes.map((d) => d.id);
    await prisma.posProductMapping.deleteMany({
      where: { dishId: { in: ids } },
    });
    await prisma.dishIngredient.deleteMany({
      where: { dishId: { in: ids } },
    });
    await prisma.dish.deleteMany({ where: { id: { in: ids } } });
  }

  const demoItems = await prisma.inventoryItem.findMany({
    where: { isDemo: true },
    select: { id: true },
  });
  if (demoItems.length) {
    const ids = demoItems.map((i) => i.id);
    await prisma.posProductMapping.deleteMany({
      where: { itemId: { in: ids } },
    });
    // Consumptions / movements already cleared for demo outlet; wipe leftovers.
    await prisma.posConsumption.deleteMany({
      where: { itemId: { in: ids } },
    });
    await prisma.outletStock.deleteMany({
      where: { itemId: { in: ids }, item: { isDemo: true } },
    });
    await prisma.inventoryItem.deleteMany({
      where: { id: { in: ids }, isDemo: true },
    });
  }

  if (outlet) {
    await prisma.outlet.delete({ where: { id: outlet.id } });
  }

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      outletId: null,
      action: "POS_DEMO_RESET",
      detail: "POS demo environment cleared. Production data untouched.",
    },
  });

  return { ok: true as const };
}

export async function getPosDemoOutlet() {
  return prisma.outlet.findFirst({
    where: { slug: POS_DEMO_OUTLET_SLUG, isDemo: true, isActive: true },
  });
}

export async function listDemoSaleProducts(outletId: string) {
  const mappings = await prisma.posProductMapping.findMany({
    where: {
      outletId,
      sourceProvider: POS_SOURCE_PROVIDER.SIMULATION,
      isActive: true,
    },
    include: {
      dish: {
        select: {
          id: true,
          name: true,
          category: true,
          sellingPrice: true,
          isActive: true,
        },
      },
      item: {
        select: {
          id: true,
          name: true,
          sku: true,
          unit: true,
          isActive: true,
        },
      },
    },
    orderBy: { externalProductId: "asc" },
  });

  return mappings.map((m) => ({
    mappingId: m.id,
    externalProductId: m.externalProductId,
    externalName:
      m.externalName ||
      m.dish?.name ||
      m.item?.name ||
      m.externalProductId,
    targetType: m.targetType,
    dishId: m.dishId,
    itemId: m.itemId,
    quantityPerSale: m.quantityPerSale,
    dish: m.dish,
    item: m.item,
  }));
}
