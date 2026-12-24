/** Fixed TrueStay inspection platform fee: NGN 1,000 stored as kobo. */
export const TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR = 100_000;

export type InspectionPaymentState = "not_required" | "unpaid" | "pending" | "paid" | "failed" | "refund_pending" | "refunded";
export type InspectionWorkflowState = "legacy" | "requested" | "proposed" | "accepted_awaiting_payment" | "scheduled" | "awaiting_confirmation" | "ready_for_release" | "completed" | "rejected" | "cancelled" | "disputed";

export function inspectionTotalMinor(agentFeeMinor: number): number {
  if (!Number.isSafeInteger(agentFeeMinor) || agentFeeMinor < 0) {
    throw new RangeError("Agent inspection fee must be a non-negative integer amount in kobo.");
  }
  const total = agentFeeMinor + TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR;
  if (!Number.isSafeInteger(total)) throw new RangeError("Inspection total exceeds the supported amount.");
  return total;
}

export function isInspectionQrEligible(input: {
  paymentState: InspectionPaymentState;
  workflowState: InspectionWorkflowState;
  scannedAt: string | null;
  expiresAt: string | null;
  now?: number;
}): boolean {
  return input.paymentState === "paid"
    && input.workflowState === "scheduled"
    && input.scannedAt === null
    && input.expiresAt !== null
    && new Date(input.expiresAt).getTime() > (input.now ?? Date.now());
}

/** This only describes workflow readiness; it never asserts provider-held funds. */
export function isInspectionSettlementReviewReady(input: {
  workflowState: InspectionWorkflowState;
  paymentState: InspectionPaymentState;
  tenantConfirmedAt: string | null;
  agentConfirmedAt: string | null;
  disputed: boolean;
}): boolean {
  return input.paymentState === "paid"
    && input.workflowState === "ready_for_release"
    && input.tenantConfirmedAt !== null
    && input.agentConfirmedAt !== null
    && !input.disputed;
}
