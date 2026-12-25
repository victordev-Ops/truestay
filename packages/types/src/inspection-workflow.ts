/** Fixed TrueStay inspection platform fee: NGN 1,000 stored as kobo. */
export const TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR = 100_000;
export const MAX_INSPECTION_GPS_DISTANCE_M = 150;
export const MAX_INSPECTION_GPS_ACCURACY_M = 100;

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

export function validateInspectionPaymentSnapshot(input: { managerFeeMinor: number; platformFeeMinor: number; totalDueMinor: number; currency?: string }): void {
  const { managerFeeMinor, platformFeeMinor, totalDueMinor, currency = "NGN" } = input;
  if (currency !== "NGN") throw new Error("Only NGN is supported.");
  if (!Number.isSafeInteger(managerFeeMinor) || managerFeeMinor < 0) throw new Error("Invalid manager fee.");
  if (platformFeeMinor !== TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR) throw new Error("Invalid platform fee.");
  if (!Number.isSafeInteger(totalDueMinor) || totalDueMinor !== inspectionTotalMinor(managerFeeMinor)) throw new Error("Invalid total.");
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

export function isGpsVerificationAcceptable(input: { distanceM: number; accuracyM: number }): boolean {
  return Number.isInteger(input.distanceM) && input.distanceM >= 0 && input.distanceM <= MAX_INSPECTION_GPS_DISTANCE_M
    && Number.isInteger(input.accuracyM) && input.accuracyM >= 0 && input.accuracyM <= MAX_INSPECTION_GPS_ACCURACY_M;
}

/** This only describes workflow readiness; it never asserts provider-held funds. */
export function isInspectionSettlementReviewReady(input: {
  workflowState: InspectionWorkflowState;
  paymentState: InspectionPaymentState;
  tenantConfirmedAt: string | null;
  agentConfirmedAt: string | null;
  qrScannedAt?: string | null;
  gpsVerifiedAt?: string | null;
  disputed: boolean;
}): boolean {
  return input.paymentState === "paid"
    && input.workflowState === "ready_for_release"
    && input.tenantConfirmedAt !== null
    && input.agentConfirmedAt !== null
    && (input.qrScannedAt === undefined || input.qrScannedAt !== null)
    && (input.gpsVerifiedAt === undefined || input.gpsVerifiedAt !== null)
    && !input.disputed;
}

export function canReleaseInspectionEscrow(input: {
  paymentState: InspectionPaymentState;
  workflowState: InspectionWorkflowState;
  settlementState: string;
  qrScannedAt: string | null;
  gpsVerifiedAt: string | null;
  tenantConfirmedAt: string | null;
  agentConfirmedAt: string | null;
  disputed: boolean;
  hasTransaction: boolean;
}): boolean {
  return input.hasTransaction
    && !input.disputed
    && input.settlementState !== "disputed"
    && isInspectionSettlementReviewReady({
      workflowState: input.workflowState,
      paymentState: input.paymentState,
      tenantConfirmedAt: input.tenantConfirmedAt,
      agentConfirmedAt: input.agentConfirmedAt,
      qrScannedAt: input.qrScannedAt,
      gpsVerifiedAt: input.gpsVerifiedAt,
      disputed: input.disputed,
    });
}
