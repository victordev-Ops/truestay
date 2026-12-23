import type { AdditionalFeeBasis, AdditionalFeeFrequency, AdditionalFeeType } from "./listing-flow.ts";

export type AgentClientStage = "leads" | "potential" | "active";

export const AGENT_CLIENT_STAGES: readonly { value: AgentClientStage; label: string }[] = [
  { value: "leads", label: "Leads" },
  { value: "potential", label: "Potential clients" },
  { value: "active", label: "Active clients" },
] as const;

export type InspectionBookingStatus = "pending" | "confirmed" | "completed" | "cancelled";

export const INSPECTION_BOOKING_STATUSES: readonly {
  value: InspectionBookingStatus;
  label: string;
}[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export type InspectionBookingDisplayStatus =
  | "upcoming"
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled";

export function inspectionBookingDisplayStatus(
  booking: { status: InspectionBookingStatus; scheduled_at: string },
  now = new Date(),
): InspectionBookingDisplayStatus {
  if (booking.status === "completed") return "completed";
  if (booking.status === "cancelled") return "cancelled";
  const scheduled = new Date(booking.scheduled_at);
  if (!Number.isNaN(scheduled.getTime()) && scheduled.getTime() < now.getTime()) {
    return booking.status === "confirmed" ? "completed" : "pending";
  }
  return booking.status === "confirmed" ? "confirmed" : "upcoming";
}

export interface AdditionalFeeInput {
  feeType: AdditionalFeeType;
  customLabel: string | null;
  basis: AdditionalFeeBasis;
  amountMinor: number | null;
  percentageBasisPoints: number | null;
  frequency: AdditionalFeeFrequency;
  description: string | null;
}

export type ClientInteractionType = "note" | "call" | "whatsapp" | "email" | "meeting" | "inspection";

export const CLIENT_INTERACTION_TYPES: readonly {
  value: ClientInteractionType;
  label: string;
}[] = [
  { value: "note", label: "Note" },
  { value: "call", label: "Call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "meeting", label: "Meeting" },
  { value: "inspection", label: "Inspection" },
] as const;
