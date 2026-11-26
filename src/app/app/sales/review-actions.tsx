"use client";

import { useActionState } from "react";

import {
  confirmVoidTreatmentAction,
  dismissTransactionAction,
  retryTransactionAction,
  type PosImportActionResult,
} from "@/lib/actions/pos-imports";
import { Button } from "@/components/ui";

const initial: PosImportActionResult = { error: null };

export function ReviewActions({
  transactionId,
  transactionType,
}: {
  transactionId: string;
  transactionType: string;
}) {
  const [retryState, retryAction, retryPending] = useActionState(
    retryTransactionAction,
    initial,
  );
  const [dismissState, dismissAction, dismissPending] = useActionState(
    dismissTransactionAction,
    initial,
  );
  const [voidState, voidAction, voidPending] = useActionState(
    confirmVoidTreatmentAction,
    initial,
  );

  return (
    <div className="space-y-3 text-sm">
      <form action={retryAction} className="flex gap-2">
        <input type="hidden" name="transactionId" value={transactionId} />
        <Button type="submit" size="sm" disabled={retryPending}>
          Retry
        </Button>
      </form>

      {(transactionType === "VOID" || transactionType === "REFUND") && (
        <form action={voidAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="transactionId" value={transactionId} />
          <label className="text-xs">
            Prep status
            <select
              name="preparationStatus"
              className="mt-1 block rounded border border-ink/10 px-2 py-1"
              defaultValue="AFTER_PREP"
            >
              <option value="BEFORE_PREP">Before prep (may reverse)</option>
              <option value="AFTER_PREP">After prep (keep deduction)</option>
            </select>
          </label>
          {transactionType === "REFUND" ? (
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" name="confirmPhysicalReturn" value="1" />
              Verified physical return (items only)
            </label>
          ) : null}
          <Button type="submit" size="sm" disabled={voidPending}>
            Confirm treatment
          </Button>
        </form>
      )}

      <form action={dismissAction} className="flex flex-wrap gap-2">
        <input type="hidden" name="transactionId" value={transactionId} />
        <input
          name="reason"
          required
          placeholder="Dismiss reason (recorded)"
          className="min-w-[12rem] flex-1 rounded border border-ink/10 px-2 py-1"
        />
        <Button type="submit" size="sm" variant="secondary" disabled={dismissPending}>
          Dismiss
        </Button>
      </form>

      {[retryState, dismissState, voidState].map((s, i) =>
        s.error ? (
          <p key={`e${i}`} className="text-danger">
            {s.error}
          </p>
        ) : s.message ? (
          <p key={`m${i}`} className="text-sage">
            {s.message}
          </p>
        ) : null,
      )}
    </div>
  );
}
