import Link from "next/link";
import type { Metadata } from "next";

import { isSuperAdmin, requireUser, resolveOutletScope } from "@/lib/auth";
import {
  POS_IMPORT_STATUS_LABELS,
  POS_MAPPING_TARGET_LABELS,
  POS_REVIEW_CODE_LABELS,
  POS_SOURCE_PROVIDER,
  POS_SOURCE_PROVIDER_LABELS,
  POS_TRANSACTION_STATUS,
  POS_TRANSACTION_STATUS_LABELS,
  POS_TRANSACTION_TYPE_LABELS,
  type PosSourceProvider,
  type PosTransactionStatus,
} from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDateTime, formatQty } from "@/lib/format";
import { getPosDemoOutlet, listDemoSaleProducts } from "@/lib/pos-demo";
import { listImportBatches } from "@/lib/pos-imports";
import { getOutlets } from "@/lib/queries";
import { listPosTransactions } from "@/lib/pos-sales";
import {
  Badge,
  Card,
  EmptyState,
  TableShell,
  Td,
  Th,
} from "@/components/ui";
import { ImportSalesForm } from "./import-form";
import { PosSimForm } from "./pos-sim-form";
import { ReviewActions } from "./review-actions";
import { SalesTabs, parseSalesTab } from "./sales-tabs";

export const metadata: Metadata = { title: "Sales & POS" };

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    outlet?: string;
    type?: string;
    status?: string;
    source?: string;
    sim?: string;
    batch?: string;
  }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const tab = parseSalesTab(params.tab);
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
  if (!params.outlet && !selectedOutletId && superAdmin) {
    selectedOutletId =
      allOutlets.find((o) => !o.isDemo)?.id ?? allOutlets[0]?.id ?? null;
  }

  const selectedOutlet = selectedOutletId
    ? allOutlets.find((o) => o.id === selectedOutletId) ??
      (await prisma.outlet.findUnique({ where: { id: selectedOutletId } }))
    : null;

  const includeDemoCatalogue = selectedOutlet?.isDemo === true;

  const [
    dishes,
    catalogueItems,
    mappedProducts,
    stockRows,
    history,
    reviewTxns,
    mappings,
    batches,
    overviewCounts,
  ] = await Promise.all([
    selectedOutletId
      ? prisma.dish.findMany({
          where: { isActive: true, isDemo: includeDemoCatalogue },
          include: { _count: { select: { ingredients: true } } },
          orderBy: [{ category: "asc" }, { name: "asc" }],
          take: 300,
        })
      : Promise.resolve([]),
    selectedOutletId
      ? prisma.inventoryItem.findMany({
          where: { isActive: true, isDemo: includeDemoCatalogue },
          include: {
            outletStock: { where: { outletId: selectedOutletId }, take: 1 },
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
      status: params.status || null,
      sourceProvider: params.source || null,
      transactionType: params.type || null,
      importBatchId: params.batch || null,
      simulationOnly:
        params.sim === "1" ? true : params.sim === "0" ? false : null,
      take: 80,
    }),
    listPosTransactions(user, {
      outletId: selectedOutletId ?? (superAdmin ? null : user.outletId),
      status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
      take: 60,
    }),
    selectedOutletId
      ? prisma.posProductMapping.findMany({
          where: { outletId: selectedOutletId, isActive: true },
          include: {
            dish: { select: { id: true, name: true } },
            item: { select: { id: true, name: true, sku: true } },
          },
          orderBy: [{ sourceProvider: "asc" }, { externalProductId: "asc" }],
          take: 200,
        })
      : Promise.resolve([]),
    selectedOutletId
      ? listImportBatches(user, selectedOutletId, 15)
      : Promise.resolve([]),
    selectedOutletId
      ? Promise.all([
          prisma.posTransaction.count({
            where: {
              outletId: selectedOutletId,
              status: POS_TRANSACTION_STATUS.PROCESSED,
              transactionType: "SALE",
            },
          }),
          prisma.posTransaction.count({
            where: {
              outletId: selectedOutletId,
              sourceProvider: { not: POS_SOURCE_PROVIDER.SIMULATION },
            },
          }),
          prisma.posTransaction.count({
            where: {
              outletId: selectedOutletId,
              status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
            },
          }),
          prisma.posProductMapping.count({
            where: { outletId: selectedOutletId, isActive: true },
          }),
          prisma.posTransaction.count({
            where: {
              outletId: selectedOutletId,
              transactionType: "REFUND",
            },
          }),
          prisma.posTransaction.count({
            where: {
              outletId: selectedOutletId,
              transactionType: "VOID",
            },
          }),
          // Unmapped = distinct external products seen on review txns with UNMAPPED
          prisma.posTransactionLine.count({
            where: {
              mappedType: "UNMAPPED",
              transaction: {
                outletId: selectedOutletId,
                status: POS_TRANSACTION_STATUS.NEEDS_REVIEW,
              },
            },
          }),
        ])
      : Promise.resolve([0, 0, 0, 0, 0, 0, 0]),
  ]);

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

  const [
    processedSales,
    importedCount,
    needsReviewCount,
    mappingCount,
    refundCount,
    voidCount,
    unmappedLineCount,
  ] = overviewCounts;

  const latestBatch = batches[0] ?? null;

  return (
    <div className="animate-page-in space-y-8">
      <header className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-clay">
          Sales &amp; POS
        </p>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-3xl text-ink md:text-4xl">
              Transaction management
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-ink-muted md:text-base">
              Simulate sales, import CSV reports, map POS products, and review
              voids or refunds. Simulated transactions never count as real
              revenue.
            </p>
          </div>
          <SalesTabs tab={tab} outletId={selectedOutletId} />
        </div>
      </header>

      {tab === "overview" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Processed sales", value: processedSales },
            { label: "Imported transactions", value: importedCount },
            { label: "Needs review", value: needsReviewCount },
            { label: "Product mappings", value: mappingCount },
            { label: "Refunds", value: refundCount },
            { label: "Voids", value: voidCount },
            { label: "Unmapped review lines", value: unmappedLineCount },
            {
              label: "Latest import",
              value: latestBatch
                ? (POS_IMPORT_STATUS_LABELS[
                    latestBatch.status as keyof typeof POS_IMPORT_STATUS_LABELS
                  ] ?? latestBatch.status)
                : "—",
            },
          ].map((stat) => (
            <Card key={stat.label} className="p-4">
              <p className="text-xs uppercase tracking-wide text-ink-muted">
                {stat.label}
              </p>
              <p className="mt-2 font-display text-2xl text-ink">{stat.value}</p>
            </Card>
          ))}
          {latestBatch ? (
            <Card className="p-4 md:col-span-2">
              <p className="text-xs uppercase tracking-wide text-ink-muted">
                Latest import detail
              </p>
              <p className="mt-2 text-sm text-ink">
                {latestBatch.originalFilename} ·{" "}
                {formatDateTime(latestBatch.createdAt)} · processed{" "}
                {latestBatch.processedCount} / review {latestBatch.reviewCount}{" "}
                / failed {latestBatch.failedCount}
              </p>
            </Card>
          ) : null}
        </div>
      ) : null}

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
      ) : null}

      {tab === "import" ? (
        <ImportSalesForm
          outlets={allOutlets.map((o) => ({
            id: o.id,
            name: o.name,
            isDemo: o.isDemo,
          }))}
          selectedOutletId={selectedOutletId}
          dishes={dishes.map((d) => ({ id: d.id, name: d.name }))}
          items={catalogueItems.map((i) => ({
            id: i.id,
            name: i.name,
            sku: i.sku,
          }))}
        />
      ) : null}

      {tab === "transactions" ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h2 className="font-display text-xl text-ink">Transactions</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Filter by outlet via the URL. Simulated rows are labelled and
              excluded from real revenue reporting.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Link
                className="text-clay hover:underline"
                href={
                  selectedOutletId
                    ? `/app/sales?tab=transactions&outlet=${selectedOutletId}&sim=0`
                    : "/app/sales?tab=transactions&sim=0"
                }
              >
                Imported only
              </Link>
              <Link
                className="text-clay hover:underline"
                href={
                  selectedOutletId
                    ? `/app/sales?tab=transactions&outlet=${selectedOutletId}&sim=1`
                    : "/app/sales?tab=transactions&sim=1"
                }
              >
                Simulation only
              </Link>
              <Link
                className="text-clay hover:underline"
                href={
                  selectedOutletId
                    ? `/app/sales?tab=transactions&outlet=${selectedOutletId}&type=REFUND`
                    : "/app/sales?tab=transactions&type=REFUND"
                }
              >
                Refunds
              </Link>
              <Link
                className="text-clay hover:underline"
                href={
                  selectedOutletId
                    ? `/app/sales?tab=transactions&outlet=${selectedOutletId}&type=VOID`
                    : "/app/sales?tab=transactions&type=VOID"
                }
              >
                Voids
              </Link>
            </div>
          </div>
          {history.length === 0 ? (
            <EmptyState
              title="No transactions"
              description="Import a CSV or run the simulator to create transactions."
            />
          ) : (
            <TableShell
              head={
                <>
                  <Th>Reference</Th>
                  <Th>Type</Th>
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
                    </Td>
                    <Td>
                      {POS_TRANSACTION_TYPE_LABELS[
                        txn.transactionType as keyof typeof POS_TRANSACTION_TYPE_LABELS
                      ] ?? txn.transactionType}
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
                    <Td>{txn.outlet.name}</Td>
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
                    </Td>
                  </tr>
                );
              })}
            </TableShell>
          )}
        </Card>
      ) : null}

      {tab === "mappings" ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h2 className="font-display text-xl text-ink">Product mappings</h2>
            <p className="mt-1 text-sm text-ink-muted">
              External POS products mapped to Larder dishes or inventory items.
              Changes do not rewrite historical consumption.
            </p>
          </div>
          {mappings.length === 0 ? (
            <EmptyState
              title="No mappings"
              description="Map products during CSV import review or from the simulator."
            />
          ) : (
            <TableShell
              head={
                <>
                  <Th>External ID</Th>
                  <Th>Name</Th>
                  <Th>Provider</Th>
                  <Th>Mapped to</Th>
                  <Th>Type</Th>
                  <Th>Qty / sale</Th>
                  <Th>Updated</Th>
                </>
              }
            >
              {mappings.map((m) => (
                <tr key={m.id}>
                  <Td className="font-medium">{m.externalProductId}</Td>
                  <Td>{m.externalName ?? "—"}</Td>
                  <Td>{m.sourceProvider}</Td>
                  <Td>
                    {m.dish?.name ?? m.item?.name ?? "—"}
                    {m.item?.sku ? (
                      <span className="text-ink-muted"> ({m.item.sku})</span>
                    ) : null}
                  </Td>
                  <Td>
                    {POS_MAPPING_TARGET_LABELS[
                      m.targetType as keyof typeof POS_MAPPING_TARGET_LABELS
                    ] ?? m.targetType}
                  </Td>
                  <Td>{formatQty(m.quantityPerSale)}</Td>
                  <Td>{formatDateTime(m.updatedAt)}</Td>
                </tr>
              ))}
            </TableShell>
          )}
        </Card>
      ) : null}

      {tab === "review" ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h2 className="font-display text-xl text-ink">Needs review</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Unmapped products, insufficient stock, unknown preparation, and
              other issues. Dismissing records a reason and does not mark the
              sale as successfully processed.
            </p>
          </div>
          {reviewTxns.length === 0 ? (
            <EmptyState
              title="Nothing to review"
              description="Imported and simulated transactions that need attention will appear here."
            />
          ) : (
            <div className="divide-y divide-ink/[0.06]">
              {reviewTxns.map((txn) => (
                <div
                  key={txn.id}
                  className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_280px]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/app/sales/${txn.id}`}
                        className="font-medium text-clay hover:underline"
                      >
                        {txn.externalId}
                      </Link>
                      <Badge tone="warn">
                        {txn.transactionType}
                      </Badge>
                      <Badge tone="neutral">{txn.sourceProvider}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">
                      {txn.reviewCode
                        ? (POS_REVIEW_CODE_LABELS[
                            txn.reviewCode as keyof typeof POS_REVIEW_CODE_LABELS
                          ] ?? txn.reviewCode)
                        : null}
                      {txn.reviewReason ? ` — ${txn.reviewReason}` : null}
                    </p>
                    <ul className="mt-2 text-sm text-ink">
                      {txn.lines.map((l) => (
                        <li key={l.id}>
                          {l.productName ?? l.externalProductId} ×{" "}
                          {formatQty(l.quantitySold)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <ReviewActions
                    transactionId={txn.id}
                    transactionType={txn.transactionType}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
