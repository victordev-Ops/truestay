import test from "node:test";
import assert from "node:assert/strict";
import {
  TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR,
  inspectionTotalMinor,
  isInspectionQrEligible,
  isInspectionSettlementReviewReady,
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

test("QR is available only after verified payment and before expiry/use", () => {
  const common = { paymentState: "paid" as const, workflowState: "scheduled" as const, scannedAt: null, expiresAt: "2026-12-24T10:00:00.000Z", now: Date.parse("2026-12-24T09:59:00.000Z") };
  assert.equal(isInspectionQrEligible(common), true);
  assert.equal(isInspectionQrEligible({ ...common, paymentState: "pending" }), false);
  assert.equal(isInspectionQrEligible({ ...common, scannedAt: "2026-12-24T09:58:00.000Z" }), false);
  assert.equal(isInspectionQrEligible({ ...common, now: Date.parse("2026-12-24T10:01:00.000Z") }), false);
});

test("two-sided attendance makes a booking review-ready, not paid out", () => {
  const base = { workflowState: "ready_for_release" as const, paymentState: "paid" as const, tenantConfirmedAt: "2026-12-24T09:00:00Z", agentConfirmedAt: "2026-12-24T09:01:00Z", disputed: false };
  assert.equal(isInspectionSettlementReviewReady(base), true);
  assert.equal(isInspectionSettlementReviewReady({ ...base, disputed: true }), false);
  assert.equal(isInspectionSettlementReviewReady({ ...base, agentConfirmedAt: null }), false);
});
