/** Shared, framework-independent inspection workflow rules for web and mobile. */
export const TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR = 100_000; // ₦1,000 in kobo
export const TRUESTAY_INSPECTION_CURRENCY = "NGN" as const;

export type InspectionWorkflowState =
  | "requested" | "accepted_awaiting_payment" | "scheduled"
  | "awaiting_inspection" | "awaiting_confirmation" | "ready_for_release"
  | "completed" | "rejected" | "cancelled" | "disputed";
export type InspectionPaymentState =
  | "unpaid" | "pending" | "paid_held" | "refund_pending" | "refunded" | "failed";

export interface InspectionPriceBreakdown {
  currency: typeof TRUESTAY_INSPECTION_CURRENCY;
  agentFeeMinor: number;
  platformFeeMinor: typeof TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR;
  totalDueMinor: number;
}

/** Agent fee is configured per property; TrueStay always adds exactly ₦1,000. */
export function calculateInspectionPrice(agentFeeMinor: number): InspectionPriceBreakdown {
  if (!Number.isSafeInteger(agentFeeMinor) || agentFeeMinor < 0) {
    throw new RangeError("Inspection fee must be a non-negative integer number of kobo.");
  }
  const totalDueMinor = agentFeeMinor + TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR;
  if (!Number.isSafeInteger(totalDueMinor)) throw new RangeError("Inspection total is too large.");
  return {
    currency: TRUESTAY_INSPECTION_CURRENCY,
    agentFeeMinor,
    platformFeeMinor: TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR,
    totalDueMinor,
  };
}

export function canIssueInspectionQr(input: {
  workflowState: InspectionWorkflowState;
  paymentState: InspectionPaymentState;
}): boolean {
  return input.workflowState === "accepted_awaiting_payment" && input.paymentState === "paid_held";
}

export function canReleaseInspectionPayment(input: {
  paymentState: InspectionPaymentState;
  workflowState: InspectionWorkflowState;
  qrScannedAt: string | null;
  agentConfirmedAt: string | null;
  tenantConfirmedAt: string | null;
  disputeReason?: string | null;
}): boolean {
  return input.paymentState === "paid_held"
    && input.workflowState === "ready_for_release"
    && Boolean(input.qrScannedAt)
    && Boolean(input.agentConfirmedAt)
    && Boolean(input.tenantConfirmedAt)
    && !input.disputeReason;
}

export function formatNairaFromMinor(minor: number): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError("Amount must be integer minor units.");
  return new Intl.NumberFormat("en-NG", {
    style: "currency", currency: "NGN", maximumFractionDigits: 2,
  }).format(minor / 100);
}
