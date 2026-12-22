export type ClientStage = "leads" | "potential" | "active";

export type ClientStageInfo = {
  id: ClientStage;
  label: string;
};

export const CLIENT_STAGES: readonly ClientStageInfo[] = [
  { id: "leads", label: "Leads" },
  { id: "potential", label: "Potential Clients" },
  { id: "active", label: "Active Clients" },
];

export type ClientRecord = {
  id: string;
  name: string;
  phone: string;
  propertyInterest: string;
  stage: ClientStage;
  createdAt: string;
};

export type BookingStatus = "upcoming" | "completed" | "cancelled";

export const BOOKING_STATUSES: readonly { id: BookingStatus; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export type InspectionBooking = {
  id: string;
  stage: ClientStage;
  clientId: string | null;
  clientName: string;
  property: string;
  scheduledAt: string;
  status: BookingStatus;
  notes: string;
  createdAt: string;
};

export type CrmState = {
  clients: ClientRecord[];
  bookings: InspectionBooking[];
};

export const EMPTY_CRM_STATE: CrmState = { clients: [], bookings: [] };

export type NewClientInput = {
  name: string;
  phone?: string;
  propertyInterest?: string;
  stage: ClientStage;
};

export type NewBookingInput = {
  stage: ClientStage;
  clientId?: string | null;
  clientName: string;
  property?: string;
  scheduledAt: string;
  notes?: string;
};

function isClientStage(value: unknown): value is ClientStage {
  return value === "leads" || value === "potential" || value === "active";
}

function isBookingStatus(value: unknown): value is BookingStatus {
  return value === "upcoming" || value === "completed" || value === "cancelled";
}

export function createCrmId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function stageLabel(stage: ClientStage): string {
  return CLIENT_STAGES.find((item) => item.id === stage)?.label ?? "Leads";
}

export function nextClientStage(stage: ClientStage): ClientStage | null {
  const index = CLIENT_STAGES.findIndex((item) => item.id === stage);
  return index >= 0 && index < CLIENT_STAGES.length - 1
    ? CLIENT_STAGES[index + 1].id
    : null;
}

export function parseCrmState(raw: string | null): CrmState {
  if (!raw) return { clients: [], bookings: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { clients: [], bookings: [] };
    const source = parsed as { clients?: unknown; bookings?: unknown };

    const clients: ClientRecord[] = [];
    if (Array.isArray(source.clients)) {
      for (const item of source.clients) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        if (
          typeof row.id !== "string" ||
          typeof row.name !== "string" ||
          !isClientStage(row.stage)
        ) {
          continue;
        }
        clients.push({
          id: row.id,
          name: row.name,
          phone: typeof row.phone === "string" ? row.phone : "",
          propertyInterest:
            typeof row.propertyInterest === "string" ? row.propertyInterest : "",
          stage: row.stage,
          createdAt: typeof row.createdAt === "string" ? row.createdAt : "",
        });
      }
    }

    const bookings: InspectionBooking[] = [];
    if (Array.isArray(source.bookings)) {
      for (const item of source.bookings) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        if (
          typeof row.id !== "string" ||
          typeof row.clientName !== "string" ||
          typeof row.scheduledAt !== "string" ||
          !isClientStage(row.stage) ||
          !isBookingStatus(row.status)
        ) {
          continue;
        }
        bookings.push({
          id: row.id,
          stage: row.stage,
          clientId: typeof row.clientId === "string" ? row.clientId : null,
          clientName: row.clientName,
          property: typeof row.property === "string" ? row.property : "",
          scheduledAt: row.scheduledAt,
          status: row.status,
          notes: typeof row.notes === "string" ? row.notes : "",
          createdAt: typeof row.createdAt === "string" ? row.createdAt : "",
        });
      }
    }

    return { clients, bookings };
  } catch {
    return { clients: [], bookings: [] };
  }
}

export function addClient(
  state: CrmState,
  input: NewClientInput,
  options: { id?: string; now?: string } = {},
): CrmState {
  const name = input.name.trim();
  if (!name) return state;
  const client: ClientRecord = {
    id: options.id ?? createCrmId("client"),
    name,
    phone: input.phone?.trim() ?? "",
    propertyInterest: input.propertyInterest?.trim() ?? "",
    stage: input.stage,
    createdAt: options.now ?? new Date().toISOString(),
  };
  return { ...state, clients: [client, ...state.clients] };
}

export function moveClientStage(
  state: CrmState,
  clientId: string,
  stage: ClientStage,
): CrmState {
  if (!isClientStage(stage)) return state;
  return {
    clients: state.clients.map((client) =>
      client.id === clientId ? { ...client, stage } : client,
    ),
    bookings: state.bookings.map((booking) =>
      booking.clientId === clientId ? { ...booking, stage } : booking,
    ),
  };
}

export function removeClient(state: CrmState, clientId: string): CrmState {
  return {
    clients: state.clients.filter((client) => client.id !== clientId),
    bookings: state.bookings.filter((booking) => booking.clientId !== clientId),
  };
}

export function addBooking(
  state: CrmState,
  input: NewBookingInput,
  options: { id?: string; now?: string } = {},
): CrmState {
  const clientName = input.clientName.trim();
  const scheduledAt = input.scheduledAt.trim();
  if (!clientName || !scheduledAt) return state;
  const booking: InspectionBooking = {
    id: options.id ?? createCrmId("inspection"),
    stage: input.stage,
    clientId: input.clientId ?? null,
    clientName,
    property: input.property?.trim() ?? "",
    scheduledAt,
    status: "upcoming",
    notes: input.notes?.trim() ?? "",
    createdAt: options.now ?? new Date().toISOString(),
  };
  return { ...state, bookings: [booking, ...state.bookings] };
}

export function updateBookingStatus(
  state: CrmState,
  bookingId: string,
  status: BookingStatus,
): CrmState {
  if (!isBookingStatus(status)) return state;
  return {
    ...state,
    bookings: state.bookings.map((booking) =>
      booking.id === bookingId ? { ...booking, status } : booking,
    ),
  };
}

export function removeBooking(state: CrmState, bookingId: string): CrmState {
  return {
    ...state,
    bookings: state.bookings.filter((booking) => booking.id !== bookingId),
  };
}

export function formatBookingTime(value: string): string {
  if (!value) return "No date set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
