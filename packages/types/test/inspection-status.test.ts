import assert from "node:assert/strict";
import test from "node:test";
import { inspectionTenantStatus, pickCurrentInspection } from "../src/inspection-status.ts";

const now = Date.parse("2027-01-01T00:00:00Z");
const row = (workflow_state: string, payment_state = "unpaid", end = "2027-01-02T00:00:00Z") =>
  ({ workflow_state, payment_state, scheduled_at: end, availability_end_at: end });
const label = (booking: ReturnType<typeof row> | null) => inspectionTenantStatus(booking, now).label;

test("labels follow database state", () => {
  assert.equal(label(null), "Book an Inspection");
  assert.equal(label(row("requested")), "Reviewing Request");
  assert.equal(label(row("accepted_awaiting_payment")), "Make Payment");
  assert.equal(label(row("accepted_awaiting_payment", "pending")), "Payment Processing");
  assert.equal(label(row("scheduled", "paid")), "Payment Successful");
  assert.equal(label(row("completed", "paid")), "Inspection Completed");
});

test("declined and expired requests cannot be paid", () => {
  assert.notEqual(inspectionTenantStatus(row("rejected"), now).action, "pay");
  assert.equal(inspectionTenantStatus(row("accepted_awaiting_payment", "unpaid", "2026-12-01T00:00:00Z"), now).action, "request");
});

test("accepted booking outranks a newer pending request", () => {
  const rows = [row("requested"), row("accepted_awaiting_payment")];
  assert.equal(pickCurrentInspection(rows, now)?.workflow_state, "accepted_awaiting_payment");
});
