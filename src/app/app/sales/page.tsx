import Link from "next/link";
import type { Metadata } from "next";

import { isSuperAdmin, requireUser, resolveOutletScope } from "@/lib/auth";
import {
  POS_SOURCE_PROVIDER_LABELS,
  POS_TRANSACTION_STATUS,
  POS_TRANSACTION_STATUS_LABELS,
  type PosSourceProvider,
  type PosTransactionStatus,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDateTime, formatQty } from "@/lib/format";
import { getPosDemoOutlet, listDemoSaleProducts } from "@/lib/pos-demo";
import { getOutlets } from "@/lib/queries";
import { listPosTransactions } from "@/lib/pos-sales";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  TableShell,
  Td,
  Th,
} from "@/components/ui";
import { PosSimForm } from "./pos-sim-form";

export const metadata: Metadata = { title: "Sales & POS" };

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; outlet?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const tab = params.tab === "history" ? "history" : "simulate";
  const superAdmin = isSuperAdmin(user);

  const [allOutlets, demoOutlet] = await Promise.all([
    superAdmin
      ? getOutlets()
      : user.outletId
        ? prisma.outlet.findMany({
            where: { id: user.outletId, isActive: true },
          })
        : Promise.resolve([]),
    getPosDemoOutlet(),
  ]);

  const scope = resolveOutletScope(user, params.outlet ?? null);
  let selectedOutletId = scope.outletId;
  if (!selectedOutletId && allOutlets.length === 1) {
    selectedOutletId = allOutlets[0].id;
  }
  // Prefer a real (non-demo) outlet when none requested.
  if (!params.outlet && !selectedOutletId && superAdmin) {
    selectedOutletId =
      allOutlets.find((o) => !o.isDemo)?.id ?? allOutlets[0]?.id ?? null;
  }

  const selectedOutlet = selectedOutletId
    ? allOutlets.find((o) => o.id === selectedOutletId) ??
      (await prisma.outlet.findUnique({ where: { id: selectedOutletId } }))
    : null;

  const includeDemoCatalogue = selectedOutlet?.isDemo === true;

  const [dishes, catalogueItems, mappedProducts, stockRows, history] =
    await Promise.all([
      selectedOutletId
        ? prisma.dish.findMany({
            where: {
              isActive: true,
              isDemo: includeDemoCatalogue,
            },
            include: {
              _count: { select: { ingredients: true } },
            },
            orderBy: [{ category: "asc" }, { name: "asc" }],
            take: 300,
          })
        : Promise.resolve([]),
      selectedOutletId
        ? prisma.inventoryItem.findMany({
            where: {
              isActive: true,
              isDemo: includeDemoCatalogue,
            },
            include: {
              outletStock: {
                where: { outletId: selectedOutletId },
                take: 1,
              },
            },
            orderBy: { name: "asc" },
            take: 400,
          })
        : Promise.resolve([]),
      selectedOutletId
        ? listDemoSaleProducts(selectedOutletId).catch(() => [])
        : Promise.resolve([]),
      selectedOutletId
        ? prisma.outletStock.findMany({
            where: {
              outletId: selectedOutletId,
              item: { isActive: true, isDemo: includeDemoCatalogue },
            },
            include: {
              item: {
                select: { id: true, name: true, sku: true, unit: true },
              },
            },
            orderBy: { item: { name: "asc" } },
            take: 80,
          })
        : Promise.resolve([]),
      listPosTransactions(user, {
        outletId: selectedOutletId ?? (superAdmin ? null : user.outletId),
        take: 40,
      }),
    ]);

  // For non-demo outlets, also surface any SIMULATION mappings created for that outlet.
  const outletMappings =
    selectedOutletId && !includeDemoCatalogue
      ? await prisma.posProductMapping.findMany({
          where: {
            outletId: selectedOutletId,
            isActive: true,
            sourceProvider: "SIMULATION",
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
        })
      : [];

  const mapped =
    includeDemoCatalogue
      ? mappedProducts
      : outletMappings.map((m) => ({
          mappingId: m.id,
          externalProductId: m.externalProductId,
          externalName:
            m.externalName ||
            m.dish?.name ||
            m.item?.name ||
            m.externalProductId,
          targetType: m.targetType,
          quantityPerSale: m.quantityPerSale,
          dish: m.dish,
          item: m.item,
        }));

  const stock = stockRows.map((row) => ({
    itemId: row.itemId,
    name: row.item.name,
    sku: row.item.sku,
    unit: row.item.unit,
    quantity: row.quantity,
  }));

  return (
    <div className="animate-page-in space-y-8">
      <header className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-clay">
          Sales &amp; POS
        </p>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-3xl text-ink md:text-4xl">
              Ingredient consumption
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-ink-muted md:text-base">
              Simulate sales against existing outlets and recipes. Applied
              transactions are labelled SIMULATION, deduct live inventory, and
              feed Stock Take reconciliation — without counting as real POS
              revenue.
            </p>
          </div>
          <div className="flex gap-2">
            <ButtonLink
              href={
                selectedOutletId
                  ? `/app/sales?outlet=${selectedOutletId}`
                  : "/app/sales"
              }
              variant={tab === "simulate" ? "primary" : "secondary"}
              size="sm"
            >
              Simulation
            </ButtonLink>
            <ButtonLink
              href={
                selectedOutletId
                  ? `/app/sales?tab=history&outlet=${selectedOutletId}`
                  : "/app/sales?tab=history"
              }
              variant={tab === "history" ? "primary" : "secondary"}
              size="sm"
            >
              Sales history
            </ButtonLink>
          </div>
        </div>
      </header>

      {tab === "simulate" ? (
        <PosSimForm
          outlets={allOutlets.map((o) => ({
            id: o.id,
            name: o.name,
            isDemo: o.isDemo,
          }))}
          selectedOutletId={selectedOutlet?.id ?? null}
          selectedOutletName={selectedOutlet?.name ?? null}
          selectedOutletIsDemo={selectedOutlet?.isDemo === true}
          dishes={dishes.map((d) => ({
            id: d.id,
            name: d.name,
            category: d.category,
            ingredientCount: d._count.ingredients,
          }))}
          items={catalogueItems.map((item) => ({
            id: item.id,
            name: item.name,
            sku: item.sku,
            unit: item.unit,
            stockQty: item.outletStock[0]?.quantity ?? 0,
          }))}
          mappedProducts={mapped}
          stock={stock}
          isSuper={superAdmin}
          demoReady={Boolean(demoOutlet)}
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h2 className="font-display text-xl text-ink">Sales history</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Simulated and future POS transactions with ingredient snapshots.
              SIMULATION rows are not real revenue.
            </p>
          </div>
          {history.length === 0 ? (
            <EmptyState
              title="No sales yet"
              description="Apply a simulated sale to see it here with full ingredient deductions."
            />
          ) : (
            <TableShell
              head={
                <>
                  <Th>Reference</Th>
                  <Th>Source</Th>
                  <Th>Outlet</Th>
                  <Th>Products</Th>
                  <Th>When</Th>
                  <Th>Status</Th>
                </>
              }
            >
              {history.map((txn) => {
                const status = txn.status as PosTransactionStatus;
                const source = txn.sourceProvider as PosSourceProvider;
                const tone =
                  status === POS_TRANSACTION_STATUS.PROCESSED
                    ? "sage"
                    : status === POS_TRANSACTION_STATUS.NEEDS_REVIEW
                      ? "warn"
                      : status === POS_TRANSACTION_STATUS.FAILED
                        ? "danger"
                        : "neutral";
                return (
                  <tr key={txn.id} className="hover:bg-cream/40">
                    <Td>
                      <Link
                        href={`/app/sales/${txn.id}`}
                        className="font-medium text-clay hover:underline"
                      >
                        {txn.externalId}
                      </Link>
                      {txn.consumptions.length > 0 ? (
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {txn.consumptions.length} ingredient
                          {txn.consumptions.length === 1 ? "" : "s"}
                        </p>
                      ) : null}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {POS_SOURCE_PROVIDER_LABELS[source] ??
                          txn.sourceProvider}
                        {source === "SIMULATION" ? (
                          <Badge tone="clay">SIMULATION</Badge>
                        ) : null}
                      </div>
                    </Td>
                    <Td>
                      {txn.outlet.name}
                      {txn.outlet.isDemo ? (
                        <span className="ml-1 text-xs text-ink-muted">
                          (sandbox)
                        </span>
                      ) : null}
                    </Td>
                    <Td>
                      <div className="max-w-xs space-y-0.5">
                        {txn.lines.map((line) => (
                          <p key={line.id} className="truncate text-sm">
                            {line.productName ?? line.externalProductId} ×{" "}
                            {formatQty(line.quantitySold)}
                          </p>
                        ))}
                      </div>
                    </Td>
                    <Td>{formatDateTime(txn.transactionAt)}</Td>
                    <Td>
                      <Badge tone={tone}>
                        {POS_TRANSACTION_STATUS_LABELS[status] ?? txn.status}
                      </Badge>
                      {txn.reviewReason ? (
                        <p className="mt-1 max-w-[14rem] text-xs text-ink-muted">
                          {txn.reviewReason}
                        </p>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </TableShell>
          )}
        </Card>
      )}
    </div>
  );
}
