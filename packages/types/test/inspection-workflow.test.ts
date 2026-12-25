import test from "node:test";
import assert from "node:assert/strict";
import {
  TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR,
  inspectionTotalMinor,
  isInspectionQrEligible,
  isInspectionSettlementReviewReady,
  validateInspectionPaymentSnapshot,
  isGpsVerificationAcceptable,
  canReleaseInspectionEscrow,
} from "../src/inspection-workflow.ts";

test("inspection fee is always exactly NGN 1,000 in kobo", () => {
  assert.equal(TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR, 100_000);
  assert.equal(inspectionTotalMinor(500_000), 600_000);
  assert.equal(inspectionTotalMinor(0), 100_000);
});

test("inspection total rejects invalid minor-unit values", () => {
  assert.throws(() => inspectionTotalMinor(-1), RangeError);
  assert.throws(() => inspectionTotalMinor(1.5), RangeError);
});

test("payment snapshot validates manager-fee and no-fee cases", () => {
  assert.doesNotThrow(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 500_000, platformFeeMinor: 100_000, totalDueMinor: 600_000, currency: "NGN" }));
  assert.doesNotThrow(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 0, platformFeeMinor: 100_000, totalDueMinor: 100_000, currency: "NGN" }));
  assert.throws(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 500_000, platformFeeMinor: 100_000, totalDueMinor: 500_000, currency: "NGN" }));
  assert.throws(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 0, platformFeeMinor: 100_000, totalDueMinor: 0, currency: "NGN" }));
  assert.throws(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 0, platformFeeMinor: 50_000, totalDueMinor: 50_000, currency: "NGN" }));
  assert.throws(() => validateInspectionPaymentSnapshot({ managerFeeMinor: -1, platformFeeMinor: 100_000, totalDueMinor: 99_999, currency: "NGN" }));
  assert.throws(() => validateInspectionPaymentSnapshot({ managerFeeMinor: 0, platformFeeMinor: 100_000, totalDueMinor: 100_000, currency: "USD" }));
});

test("QR is available only after verified payment and before expiry/use", () => {
  const common = { paymentState: "paid" as const, workflowState: "scheduled" as const, scannedAt: null, expiresAt: "2026-12-24T10:00:00.000Z", now: Date.parse("2026-12-24T09:59:00.000Z") };
  assert.equal(isInspectionQrEligible(common), true);
  assert.equal(isInspectionQrEligible({ ...common, paymentState: "pending" }), false);
  assert.equal(isInspectionQrEligible({ ...common, scannedAt: "2026-12-24T09:58:00.000Z" }), false);
  assert.equal(isInspectionQrEligible({ ...common, now: Date.parse("2026-12-24T10:01:00.000Z") }), false);
  assert.equal(isInspectionQrEligible({ ...common, workflowState: "accepted_awaiting_payment" }), false);
});

test("GPS verification requires <=150m distance and <=100m accuracy", () => {
  assert.equal(isGpsVerificationAcceptable({ distanceM: 0, accuracyM: 0 }), true);
  assert.equal(isGpsVerificationAcceptable({ distanceM: 150, accuracyM: 100 }), true);
  assert.equal(isGpsVerificationAcceptable({ distanceM: 151, accuracyM: 100 }), false);
  assert.equal(isGpsVerificationAcceptable({ distanceM: 10, accuracyM: 101 }), false);
  assert.equal(isGpsVerificationAcceptable({ distanceM: -1, accuracyM: 10 }), false);
  assert.equal(isGpsVerificationAcceptable({ distanceM: 10.5, accuracyM: 10 }), false);
});

test("two-sided attendance makes a booking review-ready, not paid out", () => {
  const base = { workflowState: "ready_for_release" as const, paymentState: "paid" as const, tenantConfirmedAt: "2026-12-24T09:00:00Z", agentConfirmedAt: "2026-12-24T09:01:00Z", disputed: false };
  assert.equal(isInspectionSettlementReviewReady(base), true);
  assert.equal(isInspectionSettlementReviewReady({ ...base, disputed: true }), false);
  assert.equal(isInspectionSettlementReviewReady({ ...base, agentConfirmedAt: null }), false);
  assert.equal(isInspectionSettlementReviewReady({ ...base, tenantConfirmedAt: null }), false);
  assert.equal(isInspectionSettlementReviewReady({ ...base, qrScannedAt: null, gpsVerifiedAt: "2026-12-24T09:00:00Z" }), false);
  assert.equal(isInspectionSettlementReviewReady({ ...base, qrScannedAt: "2026-12-24T09:00:00Z", gpsVerifiedAt: null }), false);
});

test("release eligibility requires verified prerequisites and no dispute", () => {
  const base = {
    paymentState: "paid" as const,
    workflowState: "ready_for_release" as const,
    settlementState: "eligible",
    qrScannedAt: "2026-12-24T09:00:00Z",
    gpsVerifiedAt: "2026-12-24T09:01:00Z",
    tenantConfirmedAt: "2026-12-24T09:02:00Z",
    agentConfirmedAt: "2026-12-24T09:03:00Z",
    disputed: false,
    hasTransaction: true,
  };
  assert.equal(canReleaseInspectionEscrow(base), true);
  assert.equal(canReleaseInspectionEscrow({ ...base, qrScannedAt: null }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, gpsVerifiedAt: null }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, tenantConfirmedAt: null }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, agentConfirmedAt: null }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, paymentState: "pending" }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, disputed: true }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, settlementState: "disputed" }), false);
  assert.equal(canReleaseInspectionEscrow({ ...base, hasTransaction: false }), false);
});
