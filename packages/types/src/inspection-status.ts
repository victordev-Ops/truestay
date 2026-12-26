export interface InspectionStatusInput {
  workflow_state: string;
  payment_state: string;
  scheduled_at: string;
  availability_end_at?: string | null;
  qr_token_hash?: string | null;
}

/** "request": open the request form. "pay": start or resume checkout. */
export type InspectionAction = "request" | "pay" | "none";

export interface InspectionStatus { label: string; action: InspectionAction }

const status = (label: string, action: InspectionAction = "none"): InspectionStatus => ({ label, action });

/** Tenant-facing label, derived only from stored booking state. */
export function inspectionTenantStatus(booking: InspectionStatusInput | null | undefined, now = Date.now()): InspectionStatus {
  if (!booking) return status("Book an Inspection", "request");
  const { workflow_state: workflow, payment_state: payment } = booking;
  if (workflow === "rejected") return status("Request Declined", "request");
  if (workflow === "cancelled") return status(payment === "refunded" ? "Payment Refunded" : "Request Cancelled", "request");
  if (workflow === "disputed") return status("Under Review");
  if (workflow === "completed") return status("Inspection Completed", "request");
  if (workflow === "ready_for_release") return status("Inspection Completed");
  if (workflow === "awaiting_confirmation") return status("Inspection Confirmed");
  if (workflow === "scheduled") return status(booking.qr_token_hash ? "Inspection Confirmed" : "Payment Successful");
  if (payment === "pending") return status("Payment Processing", "pay");
  const end = new Date(booking.availability_end_at ?? booking.scheduled_at).getTime();
  if (end <= now) return status("Request Expired \u2013 Book Again", "request");
  if (workflow === "accepted_awaiting_payment") return status(payment === "failed" ? "Payment Failed \u2013 Retry" : "Make Payment", "pay");
  if (workflow === "proposed") return status("New Time Proposed");
  if (workflow === "requested") return status("Reviewing Request");
  return status("Book an Inspection", "request");
}

/** The booking that should drive the button when a tenant has several. Input is newest first. */
export function pickCurrentInspection<T extends InspectionStatusInput>(rows: T[], now = Date.now()): T | null {
  const rank = (row: T) => {
    if (["scheduled", "awaiting_confirmation", "ready_for_release", "disputed"].includes(row.workflow_state)) return 3;
    if (row.payment_state === "pending") return 3;
    const live = new Date(row.availability_end_at ?? row.scheduled_at).getTime() > now;
    if (live && row.workflow_state === "accepted_awaiting_payment") return 2;
    if (live && ["requested", "proposed"].includes(row.workflow_state)) return 1;
    return 0;
  };
  return rows.reduce<T | null>((best, row) => (!best || rank(row) > rank(best) ? row : best), null);
}
