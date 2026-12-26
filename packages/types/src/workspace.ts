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

/** Required mobile-first CRM section order in the agent workspace. */
export const AGENT_WORKSPACE_SECTIONS = [
  { id: "dashboard", label: "Dashboard overview" },
  { id: "clients", label: "Clients and leads" },
  { id: "inspections", label: "Inspection management" },
  { id: "interactions", label: "Client interaction history" },
  { id: "listings", label: "Property listings" },
] as const;

export type AgentWorkspaceSectionId = (typeof AGENT_WORKSPACE_SECTIONS)[number]["id"];

/** Build a safe WhatsApp click-to-chat URL for a Nigerian phone number. */
export function whatsappPhoneHref(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  if (!raw) return null;
  let digits = raw.replace(/\D+/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) {
    digits = `234${digits.slice(1)}`;
  } else if (digits.length === 10 && !digits.startsWith("234")) {
    digits = `234${digits}`;
  }
  if (digits.length < 7 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}

export function formatLocalDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localDateKeyFromDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatLocalDateKey(date);
}

export interface CalendarDayCell {
  key: string;
  day: number;
  inMonth: boolean;
}

/** Six-week Sunday-first calendar grid for one local month. */
export function buildMonthCalendar(year: number, monthIndex: number): CalendarDayCell[] {
  const first = new Date(year, monthIndex, 1);
  const start = new Date(year, monthIndex, 1 - first.getDay());
  const cells: CalendarDayCell[] = [];
  for (let offset = 0; offset < 42; offset += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    cells.push({
      key: formatLocalDateKey(day),
      day: day.getDate(),
      inMonth: day.getMonth() === monthIndex && day.getFullYear() === year,
    });
  }
  return cells;
}

export function parseWholeNairaToMinor(value: string): number | null {
  const cleaned = value.trim().replace(/,/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const major = Number(cleaned);
  const minor = major * 100;
  return Number.isSafeInteger(minor) ? minor : null;
}
