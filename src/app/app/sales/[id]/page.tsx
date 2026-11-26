import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { requireUser } from "@/lib/auth";
import {
  POS_PREPARATION_STATUS_LABELS,
  POS_SOURCE_PROVIDER_LABELS,
  POS_TRANSACTION_STATUS,
  POS_TRANSACTION_STATUS_LABELS,
  POS_TRANSACTION_TYPE_LABELS,
  type PosSourceProvider,
  type PosTransactionStatus,
} from "@/lib/constants";
import { formatDateTime, formatQty } from "@/lib/format";
import { getPosTransaction } from "@/lib/pos-sales";
import { Badge, ButtonLink, Card, TableShell, Td, Th } from "@/components/ui";
import { ReviewActions } from "../review-actions";

export const metadata: Metadata = { title: "POS transaction" };

export default async function PosTransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const txn = await getPosTransaction(user, id);
  if (!txn) notFound();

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
    <div className="animate-page-in space-y-8">
      <header className="space-y-3">
        <ButtonLink href="/app/sales?tab=transactions" variant="ghost" size="sm">
          ← Transactions
        </ButtonLink>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="clay">
            {POS_SOURCE_PROVIDER_LABELS[source] ?? txn.sourceProvider}
          </Badge>
          <Badge tone="neutral">
            {POS_TRANSACTION_TYPE_LABELS[
              txn.transactionType as keyof typeof POS_TRANSACTION_TYPE_LABELS
            ] ?? txn.transactionType}
          </Badge>
          <Badge tone={tone}>
            {POS_TRANSACTION_STATUS_LABELS[status] ?? txn.status}
          </Badge>
          {txn.outlet.isDemo ? <Badge tone="warn">Demo outlet</Badge> : null}
        </div>
        <h1 className="font-display text-3xl text-ink">{txn.externalId}</h1>
        <p className="text-sm text-ink-muted">
          {txn.outlet.name} · {formatDateTime(txn.transactionAt)}
          {txn.processedAt
            ? ` · processed ${formatDateTime(txn.processedAt)}`
            : null}
          {txn.preparationStatus && txn.preparationStatus !== "NOT_APPLICABLE"
            ? ` · prep ${POS_PREPARATION_STATUS_LABELS[txn.preparationStatus as keyof typeof POS_PREPARATION_STATUS_LABELS] ?? txn.preparationStatus}`
            : null}
        </p>
        {txn.importBatch ? (
          <p className="text-sm text-ink-muted">
            Import: {txn.importBatch.originalFilename} ({txn.importBatch.status})
          </p>
        ) : null}
        {txn.originalTransaction ? (
          <p className="text-sm text-ink-muted">
            Original:{" "}
            <Link
              href={`/app/sales/${txn.originalTransaction.id}`}
              className="text-clay hover:underline"
            >
              {txn.originalTransaction.externalId}
            </Link>
          </p>
        ) : null}
        {txn.reviewReason ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {txn.reviewReason}
          </p>
        ) : null}
        {txn.note ? (
          <p className="text-sm text-ink-soft">{txn.note}</p>
        ) : null}
        {status === POS_TRANSACTION_STATUS.NEEDS_REVIEW ? (
          <Card className="p-4">
            <ReviewActions
              transactionId={txn.id}
              transactionType={txn.transactionType}
            />
          </Card>
        ) : null}
      </header>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-ink/[0.06] px-5 py-4">
          <h2 className="font-display text-xl text-ink">Products sold</h2>
        </div>
        <TableShell
          head={
            <>
              <Th>POS product</Th>
              <Th>Qty</Th>
              <Th>Mapped as</Th>
            </>
          }
        >
          {txn.lines.map((line) => (
            <tr key={line.id}>
              <Td>
                <p className="font-medium text-ink">
                  {line.productName ?? line.externalProductId}
                </p>
                <p className="text-xs text-ink-muted">
                  {line.externalProductId}
                </p>
              </Td>
              <Td>{formatQty(line.quantitySold)}</Td>
              <Td>{line.mappedType ?? "—"}</Td>
            </tr>
          ))}
        </TableShell>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-ink/[0.06] px-5 py-4">
          <h2 className="font-display text-xl text-ink">
            Ingredient consumption
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Historical snapshot at processing time — preserved if recipes change
            later. Also visible in{" "}
            <Link
              href="/app/inventory/history"
              className="text-clay hover:underline"
            >
              Stock Movement History
            </Link>
            .
          </p>
        </div>
        {txn.consumptions.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted">
            No ingredients were deducted for this transaction.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-cream/70 text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Ingredient</th>
                  <th className="px-5 py-3 font-medium">Before</th>
                  <th className="px-5 py-3 font-medium">Change</th>
                  <th className="px-5 py-3 font-medium">After</th>
                  <th className="px-5 py-3 font-medium">Conversion snapshot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.05]">
                {txn.consumptions.map((row) => {
                  let snapshot: Array<{ conversionNote?: string }> = [];
                  try {
                    const parsed = JSON.parse(row.recipeSnapshotJson);
                    snapshot = Array.isArray(parsed) ? parsed : [];
                  } catch {
                    snapshot = [];
                  }
                  return (
                    <tr key={row.id} className="bg-white align-top">
                      <td className="px-5 py-3">
                        <p className="font-medium text-ink">{row.item.name}</p>
                        <p className="text-xs text-ink-muted">{row.item.sku}</p>
                      </td>
                      <td className="px-5 py-3 text-ink-soft">
                        {formatQty(row.quantityBefore)} {row.unit}
                      </td>
                      <td className="px-5 py-3 font-medium text-clay">
                        {formatQty(row.quantityChange)} {row.unit}
                      </td>
                      <td className="px-5 py-3">
                        {formatQty(row.quantityAfter)} {row.unit}
                      </td>
                      <td className="px-5 py-3 text-xs text-ink-muted">
                        {snapshot.length === 0
                          ? "—"
                          : snapshot
                              .map((s) => s.conversionNote)
                              .filter(Boolean)
                              .join(" · ")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {txn.consumptionReversals.length > 0 ? (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-ink/[0.06] px-5 py-4">
            <h2 className="font-display text-xl text-ink">
              Inventory reversals
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Restored from historical consumption snapshots — not current recipes.
            </p>
          </div>
          <TableShell
            head={
              <>
                <Th>Ingredient</Th>
                <Th>Restored</Th>
                <Th>Reason</Th>
                <Th>When</Th>
              </>
            }
          >
            {txn.consumptionReversals.map((r) => (
              <tr key={r.id}>
                <Td>{r.item.name}</Td>
                <Td>
                  +{formatQty(r.quantityRestored)} {r.unit}
                </Td>
                <Td>{r.reason}</Td>
                <Td>{formatDateTime(r.createdAt)}</Td>
              </tr>
            ))}
          </TableShell>
        </Card>
      ) : null}

      {txn.reversals.length > 0 ? (
        <Card className="p-5">
          <h2 className="font-display text-xl text-ink">Linked voids / refunds</h2>
          <ul className="mt-3 space-y-1 text-sm">
            {txn.reversals.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/app/sales/${r.id}`}
                  className="text-clay hover:underline"
                >
                  {r.externalId}
                </Link>{" "}
                · {r.transactionType} · {r.status}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {txn.rawPayloadJson ? (
        <Card className="p-5">
          <h2 className="font-display text-xl text-ink">Original imported data</h2>
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-cream/50 p-3 text-xs text-ink-muted">
            {txn.rawPayloadJson}
          </pre>
        </Card>
      ) : null}
    </div>
  );
}
