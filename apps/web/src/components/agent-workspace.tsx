"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createAgentClient,
  createAgentClientInteraction,
  createInspectionBooking,
  deleteAgentClient,
  describeWorkspaceError,
  listAgentClientInteractions,
  listAgentClients,
  listInspectionBookings,
  listManagedPropertyMedia,
  updateAgentClient,
  updateInspectionBookingStatus,
  updateManagedPropertyStatus,
  type AgentClientInteractionRow,
  type AgentClientRow,
  type InspectionBookingItem,
  type ManagedPropertyItem,
  type ManagedPropertyMedia,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  AGENT_CLIENT_STAGES,
  AGENT_WORKSPACE_SECTIONS,
  CLIENT_INTERACTION_TYPES,
  buildMonthCalendar,
  inspectionBookingDisplayStatus,
  localDateKeyFromDateTime,
  whatsappPhoneHref,
  type AgentClientStage,
  type ClientInteractionType,
  type InspectionBookingDisplayStatus,
  type InspectionBookingStatus,
} from "@truestay/types";
import { CustomSelect } from "@/components/custom-select";
import { InspectionActivityWorkspace } from "@/components/inspection-activity-workspace";
import {
  ArrowRightIcon,
  CheckShieldIcon,
  MapPinIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/icons";

type ListingTab = "all" | "published" | "draft" | "inactive";
type InspectionFilter = "all" | InspectionBookingDisplayStatus;

const STAGE_OPTIONS = AGENT_CLIENT_STAGES.map((stage) => ({
  value: stage.value,
  label: stage.label,
}));

const INTERACTION_TYPE_OPTIONS = CLIENT_INTERACTION_TYPES.map((item) => ({
  value: item.value,
  label: item.label,
}));

const INSPECTION_FILTERS: readonly { value: InspectionFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

function formatMinorPrice(amountMinor: number, currency: string): string {
  const code = (currency || "NGN").trim() || "NGN";
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amountMinor / 100);
  } catch {
    return `${code} ${(amountMinor / 100).toLocaleString("en-NG")}`;
  }
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  try {
    return new Intl.DateTimeFormat("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function propertyTabForStatus(status: ManagedPropertyItem["status"]): Exclude<ListingTab, "all"> {
  if (status === "published") return "published";
  if (status === "draft" || status === "pending_review") return "draft";
  return "inactive";
}

function statusBadgeClass(displayStatus: InspectionBookingDisplayStatus): string {
  if (displayStatus === "confirmed" || displayStatus === "completed") return "ws-pill ws-pill-live";
  if (displayStatus === "cancelled") return "ws-pill ws-pill-warn";
  return "ws-pill ws-pill-muted";
}

function displayStatusLabel(displayStatus: InspectionBookingDisplayStatus): string {
  if (displayStatus === "upcoming") return "Upcoming";
  if (displayStatus === "pending") return "Pending";
  if (displayStatus === "confirmed") return "Confirmed";
  if (displayStatus === "completed") return "Completed";
  return "Cancelled";
}

export function AgentWorkspace({
  client,
  userId,
  properties,
  workspaceRole,
}: {
  client: TrueStaySupabaseClient;
  userId: string;
  properties: ManagedPropertyItem[];
  workspaceRole: "agent" | "landlord";
}) {
  const [listings, setListings] = useState<ManagedPropertyItem[]>(properties);
  const [mediaByProperty, setMediaByProperty] = useState<Record<string, ManagedPropertyMedia[]>>({});
  const [mediaError, setMediaError] = useState("");
  const [listingTab, setListingTab] = useState<ListingTab>("all");
  const [busyPropertyId, setBusyPropertyId] = useState<string | null>(null);
  const [listingError, setListingError] = useState("");
  const [listingNotice, setListingNotice] = useState("");

  const [crmLoading, setCrmLoading] = useState(true);
  const [crmError, setCrmError] = useState("");
  const [clients, setClients] = useState<AgentClientRow[]>([]);
  const [interactions, setInteractions] = useState<AgentClientInteractionRow[]>([]);
  const [bookings, setBookings] = useState<InspectionBookingItem[]>([]);

  const [clientSearch, setClientSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | AgentClientStage>("all");
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientStage, setClientStage] = useState<AgentClientStage>("leads");
  const [clientInterest, setClientInterest] = useState("");
  const [clientNotes, setClientNotes] = useState("");
  const [savingClient, setSavingClient] = useState(false);
  const [clientFormError, setClientFormError] = useState("");
  const [busyClientId, setBusyClientId] = useState<string | null>(null);
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);
  const [interactionType, setInteractionType] = useState<ClientInteractionType>("note");
  const [interactionSummary, setInteractionSummary] = useState("");
  const [savingInteraction, setSavingInteraction] = useState(false);
  const [interactionError, setInteractionError] = useState("");

  const [inspectionFilter, setInspectionFilter] = useState<InspectionFilter>("all");
  const [bookingFormOpen, setBookingFormOpen] = useState(false);
  const [bookingClientId, setBookingClientId] = useState("");
  const [bookingPropertyId, setBookingPropertyId] = useState("");
  const [bookingScheduledAt, setBookingScheduledAt] = useState("");
  const [bookingNotes, setBookingNotes] = useState("");
  const [savingBooking, setSavingBooking] = useState(false);
  const [bookingFormError, setBookingFormError] = useState("");
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [bookingActionError, setBookingActionError] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string | null>(null);
  const [interactionSearch, setInteractionSearch] = useState("");
  const [interactionTypeFilter, setInteractionTypeFilter] = useState<"all" | ClientInteractionType>("all");
  const [historyClientId, setHistoryClientId] = useState("");

  useEffect(() => {
    setListings(properties);
  }, [properties]);

  useEffect(() => {
    setNowMs(Date.now());
  }, [bookings]);

  const propertyIdsKey = useMemo(
    () => listings.map((property) => property.id).join(","),
    [listings],
  );

  useEffect(() => {
    if (!propertyIdsKey) {
      setMediaByProperty({});
      return;
    }
    let active = true;
    const ids = propertyIdsKey.split(",").filter(Boolean);
    void listManagedPropertyMedia(client, ids)
      .then((media) => {
        if (!active) return;
        const grouped: Record<string, ManagedPropertyMedia[]> = {};
        for (const item of media) {
          const current = grouped[item.property_id] ?? [];
          current.push(item);
          grouped[item.property_id] = current;
        }
        setMediaByProperty(grouped);
        setMediaError("");
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Failed to load managed property media", error);
          setMediaError("Listing media could not be loaded right now.");
        }
      });
    return () => {
      active = false;
    };
  }, [client, propertyIdsKey]);

  const loadCrm = useCallback(async () => {
    if (workspaceRole !== "agent") { setCrmLoading(false); return; }
    setCrmLoading(true);
    setCrmError("");
    try {
      const [clientRows, interactionRows, bookingRows] = await Promise.all([
        listAgentClients(client, userId),
        listAgentClientInteractions(client, userId),
        listInspectionBookings(client, userId),
      ]);
      setClients(clientRows);
      setInteractions(interactionRows);
      setBookings(bookingRows);
    } catch (error: unknown) {
      console.error("Failed to load agent workspace records", error);
      setCrmError(
        describeWorkspaceError(error, "We couldn’t load your clients and inspections right now."),
      );
    } finally {
      setCrmLoading(false);
    }
  }, [client, userId, workspaceRole]);

  useEffect(() => {
    void loadCrm();
  }, [loadCrm]);

  const listingCounts = useMemo(
    () => ({
      all: listings.length,
      published: listings.filter((item) => propertyTabForStatus(item.status) === "published").length,
      draft: listings.filter((item) => propertyTabForStatus(item.status) === "draft").length,
      inactive: listings.filter((item) => propertyTabForStatus(item.status) === "inactive").length,
    }),
    [listings],
  );

  const visibleListings = useMemo(() => {
    if (listingTab === "all") return listings;
    return listings.filter((item) => propertyTabForStatus(item.status) === listingTab);
  }, [listingTab, listings]);

  const filteredClients = useMemo(() => {
    const query = clientSearch.trim().toLowerCase();
    return clients.filter((item) => {
      if (stageFilter !== "all" && item.stage !== stageFilter) return false;
      if (!query) return true;
      return [
        item.full_name,
        item.phone,
        item.email,
        item.property_interest,
        item.notes,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [clientSearch, clients, stageFilter]);

  const stageCounts = useMemo(() => {
    const counts: Record<"all" | AgentClientStage, number> = {
      all: clients.length,
      leads: 0,
      potential: 0,
      active: 0,
    };
    for (const item of clients) {
      if (item.stage === "leads" || item.stage === "potential" || item.stage === "active") {
        counts[item.stage] += 1;
      }
    }
    return counts;
  }, [clients]);

  const filteredBookings = useMemo(() => {
    const now = new Date();
    return bookings
      .map((booking) => ({
        booking,
        displayStatus: inspectionBookingDisplayStatus(
          { status: booking.status as InspectionBookingStatus, scheduled_at: booking.scheduled_at },
          now,
        ),
      }))
      .filter((item) => inspectionFilter === "all" || item.displayStatus === inspectionFilter)
      .filter(
        (item) =>
          !selectedCalendarDay ||
          localDateKeyFromDateTime(item.booking.scheduled_at) === selectedCalendarDay,
      )
      .sort((a, b) => a.booking.scheduled_at.localeCompare(b.booking.scheduled_at));
  }, [bookings, inspectionFilter, selectedCalendarDay]);

  const calendarCells = useMemo(
    () => buildMonthCalendar(calendarMonth.getFullYear(), calendarMonth.getMonth()),
    [calendarMonth],
  );

  const bookingsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const booking of bookings) {
      const key = localDateKeyFromDateTime(booking.scheduled_at);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [bookings]);

  const filteredInteractions = useMemo(() => {
    const query = interactionSearch.trim().toLowerCase();
    return interactions.filter((interaction) => {
      if (interactionTypeFilter !== "all" && interaction.interaction_type !== interactionTypeFilter) {
        return false;
      }
      if (!query) return true;
      const clientName =
        clients.find((item) => item.id === interaction.client_id)?.full_name ?? "";
      return `${clientName} ${interaction.summary}`.toLowerCase().includes(query);
    });
  }, [clients, interactionSearch, interactionTypeFilter, interactions]);

  const inspectionCounts = useMemo(() => {
    const now = new Date();
    const counts: Record<InspectionFilter, number> = {
      all: bookings.length,
      upcoming: 0,
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const booking of bookings) {
      const display = inspectionBookingDisplayStatus(
        { status: booking.status as InspectionBookingStatus, scheduled_at: booking.scheduled_at },
        now,
      );
      counts[display] += 1;
    }
    return counts;
  }, [bookings]);

  async function handleListingStatusChange(
    property: ManagedPropertyItem,
    status: "published" | "archived",
  ) {
    if (busyPropertyId) return;
    setBusyPropertyId(property.id);
    setListingError("");
    setListingNotice("");
    try {
      const updated = await updateManagedPropertyStatus(client, property.id, status);
      setListings((current) =>
        current.map((item) =>
          item.id === property.id
            ? { ...item, status: updated.status as ManagedPropertyItem["status"] }
            : item,
        ),
      );
      setListingNotice(
        status === "archived"
          ? `“${property.title}” was archived.`
          : `“${property.title}” is published.`,
      );
    } catch (error: unknown) {
      setListingError(
        describeWorkspaceError(error, "We couldn’t update this listing. Please try again."),
      );
    } finally {
      setBusyPropertyId(null);
    }
  }

  function resetClientForm() {
    setEditingClientId(null);
    setClientName("");
    setClientPhone("");
    setClientEmail("");
    setClientStage("leads");
    setClientInterest("");
    setClientNotes("");
    setClientFormError("");
  }

  function openAddClient() {
    resetClientForm();
    setClientFormOpen(true);
  }

  function openEditClient(item: AgentClientRow) {
    setEditingClientId(item.id);
    setClientName(item.full_name);
    setClientPhone(item.phone ?? "");
    setClientEmail(item.email ?? "");
    setClientStage(
      item.stage === "potential" || item.stage === "active" ? item.stage : "leads",
    );
    setClientInterest(item.property_interest ?? "");
    setClientNotes(item.notes ?? "");
    setClientFormError("");
    setClientFormOpen(true);
  }

  async function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingClient) return;
    setSavingClient(true);
    setClientFormError("");
    const payload = {
      full_name: clientName,
      phone: clientPhone,
      email: clientEmail,
      stage: clientStage,
      property_interest: clientInterest,
      notes: clientNotes,
    };
    try {
      if (editingClientId) {
        const updated = await updateAgentClient(client, userId, editingClientId, payload);
        setClients((currentSuper) =>
          currentSuper.map((item) => (item.id === updated.id ? updated : item)),
        );
      } else {
        const created = await createAgentClient(client, userId, payload);
        setClients((currentSuper) => [created, ...currentSuper]);
      }
      setClientFormOpen(false);
      resetClientForm();
    } catch (error: unknown) {
      setClientFormError(
        describeWorkspaceError(error, "We couldn’t save this client. Please try again."),
      );
    } finally {
      setSavingClient(false);
    }
  }

  async function handleDeleteClient(item: AgentClientRow) {
    if (busyClientId) return;
    const confirmed =
      typeof window === "undefined" ||
      window.confirm(`Remove ${item.full_name} from your client records?`);
    if (!confirmed) return;
    setBusyClientId(item.id);
    setCrmError("");
    try {
      await deleteAgentClient(client, userId, item.id);
      setClients((current) => current.filter((row) => row.id !== item.id));
      setInteractions((current) => current.filter((row) => row.client_id !== item.id));
      if (expandedClientId === item.id) setExpandedClientId(null);
    } catch (error: unknown) {
      setCrmError(describeWorkspaceError(error, "We couldn’t remove this client."));
    } finally {
      setBusyClientId(null);
    }
  }

  function toggleClientInteractions(clientId: string) {
    setExpandedClientId((current) => (current === clientId ? null : clientId));
    setInteractionSummary("");
    setInteractionError("");
  }

  async function submitInteraction(event: FormEvent<HTMLFormElement>, clientId: string) {
    event.preventDefault();
    if (savingInteraction) return;
    setSavingInteraction(true);
    setInteractionError("");
    try {
      const created = await createAgentClientInteraction(client, userId, clientId, {
        interaction_type: interactionType,
        summary: interactionSummary,
      });
      setInteractions((current) => [created, ...current]);
      setInteractionSummary("");
    } catch (error: unknown) {
      setInteractionError(
        describeWorkspaceError(error, "We couldn’t save this interaction. Please try again."),
      );
    } finally {
      setSavingInteraction(false);
    }
  }

  const clientOptions = useMemo(
    () =>
      clients.map((item) => ({
        value: item.id,
        label: item.full_name,
      })),
    [clients],
  );

  const propertyOptions = useMemo(
    () =>
      listings.map((item) => ({
        value: item.id,
        label: `${item.title} · ${item.status.replaceAll("_", " ")}`,
      })),
    [listings],
  );

  const selectedBookingClient = clients.find((item) => item.id === bookingClientId) ?? null;
  const selectedBookingProperty =
    listings.find((item) => item.id === bookingPropertyId) ?? null;

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingBooking) return;
    if (!selectedBookingClient) {
      setBookingFormError("Choose a saved client for the inspection.");
      return;
    }
    if (!selectedBookingProperty) {
      setBookingFormError("Choose one of your managed properties for the inspection.");
      return;
    }
    if (!bookingScheduledAt) {
      setBookingFormError("Choose the inspection date and time.");
      return;
    }
    setSavingBooking(true);
    setBookingFormError("");
    try {
      await createInspectionBooking(client, userId, {
        client_id: selectedBookingClient.id,
        property_id: selectedBookingProperty.id,
        client_name: selectedBookingClient.full_name,
        property_label: selectedBookingProperty.title,
        scheduled_at: bookingScheduledAt,
        notes: bookingNotes,
      });
      const refreshed = await listInspectionBookings(client, userId);
      setBookings(refreshed);
      setBookingFormOpen(false);
      setBookingClientId("");
      setBookingPropertyId("");
      setBookingScheduledAt("");
      setBookingNotes("");
    } catch (error: unknown) {
      setBookingFormError(
        describeWorkspaceError(error, "We couldn’t book this inspection. Please try again."),
      );
    } finally {
      setSavingBooking(false);
    }
  }

  async function handleBookingStatus(booking: InspectionBookingItem, status: InspectionBookingStatus) {
    if (busyBookingId) return;
    setBusyBookingId(booking.id);
    setBookingActionError("");
    try {
      const updated = await updateInspectionBookingStatus(client, userId, booking.id, status);
      setBookings((current) =>
        current.map((item) =>
          item.id === updated.id
            ? { ...item, status: updated.status, notes: updated.notes, updated_at: updated.updated_at }
            : item,
        ),
      );
    } catch (error: unknown) {
      setBookingActionError(
        describeWorkspaceError(error, "We couldn’t update this inspection. Please try again."),
      );
    } finally {
      setBusyBookingId(null);
    }
  }

  return (
    <>
      {workspaceRole === "agent" && (
      <section className="ws-section agent-dashboard" id="agent-dashboard" aria-labelledby="agent-dashboard-title">
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">DASHBOARD OVERVIEW</p>
            <h2 id="agent-dashboard-title">Your workspace at a glance</h2>
            <p>Monitor leads, appointments, client follow-ups and listings from one place.</p>
          </div>
          {workspaceRole === "agent" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openAddClient}>
              <PlusIcon width={15} height={15} />
              Add client
            </button>
          )}
        </div>
        <div className="ws-stats agent-dashboard-stats">
          <div className="ws-stat">
            <span>Clients &amp; leads</span>
            <strong>{clients.length}</strong>
          </div>
          <div className="ws-stat">
            <span>Active clients</span>
            <strong>{stageCounts.active}</strong>
          </div>
          <div className="ws-stat">
            <span>Upcoming inspections</span>
            <strong>{inspectionCounts.upcoming + inspectionCounts.pending + inspectionCounts.confirmed}</strong>
          </div>
          <div className="ws-stat">
            <span>Interactions logged</span>
            <strong>{interactions.length}</strong>
          </div>
          <div className="ws-stat">
            <span>Published listings</span>
            <strong>{listingCounts.published}</strong>
          </div>
          <div className="ws-stat">
            <span>Total listings</span>
            <strong>{listings.length}</strong>
          </div>
        </div>
        <nav className="agent-section-nav" aria-label="Agent workspace sections">
          {AGENT_WORKSPACE_SECTIONS.map((section) => (
            <a key={section.id} href={`#agent-${section.id}`} className="agent-section-link">
              {section.label}
            </a>
          ))}
        </nav>
        {workspaceRole === "agent" && (
          <div className="agent-quick-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setBookingFormOpen(true);
                setBookingFormError("");
                document.getElementById("agent-inspections")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Book inspection
            </button>
            <a className="btn btn-secondary btn-sm" href="#agent-interactions">
              Log client interaction
            </a>
          </div>
        )}
      </section>
      )}

      <section className="ws-section" id="agent-clients" aria-labelledby="agent-clients-title" hidden={workspaceRole !== "agent"}>
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">CLIENT MANAGEMENT</p>
            <h2 id="agent-clients-title">Clients</h2>
            <p>
              Search, update and record interactions for the clients saved to your account.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openAddClient}>
            <PlusIcon width={15} height={15} />
            Add client
          </button>
        </div>

        {crmError && (
          <p className="ws-banner ws-banner-error" role="alert">
            {crmError}
          </p>
        )}

        <div className="agent-crm-toolbar">
          <label className="agent-search">
            <SearchIcon width={16} height={16} />
            <span className="sr-only">Search clients</span>
            <input
              type="search"
              value={clientSearch}
              onChange={(event) => setClientSearch(event.target.value)}
              placeholder="Search name, phone, email or interest"
            />
          </label>
          <CustomSelect
            value={stageFilter}
            options={[{ value: "all", label: `All stages (${stageCounts.all})` }, ...STAGE_OPTIONS]}
            onChange={(value) => setStageFilter(value as "all" | AgentClientStage)}
            ariaLabel="Filter clients by stage"
            className="agent-stage-select"
          />
        </div>

        {clientFormOpen && (
          <form className="agent-form-card" onSubmit={submitClient}>
            <div className="agent-form-head">
              <h3>{editingClientId ? "Edit client" : "Add client"}</h3>
              <button
                type="button"
                className="ws-cap-link"
                onClick={() => {
                  setClientFormOpen(false);
                  resetClientForm();
                }}
              >
                Cancel
              </button>
            </div>
            {clientFormError && (
              <p className="ws-banner ws-banner-error" role="alert">
                {clientFormError}
              </p>
            )}
            <div className="agent-form-grid">
              <label>
                <span>Full name</span>
                <input
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                  required
                  maxLength={160}
                />
              </label>
              <label>
                <span>Stage</span>
                <CustomSelect
                  value={clientStage}
                  options={STAGE_OPTIONS}
                  onChange={(value) => setClientStage(value as AgentClientStage)}
                  ariaLabel="Client stage"
                />
              </label>
              <label>
                <span>Phone</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={clientPhone}
                  onChange={(event) => setClientPhone(event.target.value)}
                  maxLength={40}
                />
              </label>
              <label>
                <span>Email</span>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(event) => setClientEmail(event.target.value)}
                  maxLength={254}
                />
              </label>
              <label className="agent-form-wide">
                <span>Property interest</span>
                <input
                  value={clientInterest}
                  onChange={(event) => setClientInterest(event.target.value)}
                  maxLength={240}
                  placeholder="e.g. 2-bedroom in Lekki"
                />
              </label>
              <label className="agent-form-wide">
                <span>Notes</span>
                <textarea
                  value={clientNotes}
                  onChange={(event) => setClientNotes(event.target.value)}
                  maxLength={1000}
                  rows={3}
                />
              </label>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingClient}>
              {savingClient
                ? editingClientId
                  ? "Saving changes…"
                  : "Adding client…"
                : editingClientId
                  ? "Save changes"
                  : "Add client"}
            </button>
          </form>
        )}

        {crmLoading ? (
          <p className="ws-discovery-empty" role="status">
            Loading clients…
          </p>
        ) : filteredClients.length > 0 ? (
          <div className="agent-client-list">
            {filteredClients.map((item) => {
              const busy = busyClientId === item.id;
              const expanded = expandedClientId === item.id;
              const clientInteractions = interactions.filter(
                (interaction) => interaction.client_id === item.id,
              );
              const stageLabel =
                AGENT_CLIENT_STAGES.find((stage) => stage.value === item.stage)?.label ??
                item.stage;
              const whatsappHref = whatsappPhoneHref(item.phone);
              return (
                <article className="agent-client-card" key={item.id}>
                  <div className="agent-client-head">
                    <div>
                      <h3>{item.full_name}</h3>
                      <span className="ws-pill ws-pill-muted">{stageLabel}</span>
                    </div>
                    <div className="agent-card-actions">
                      {item.phone && (
                        <a className="btn btn-secondary btn-sm" href={`tel:${item.phone}`}>
                          Call
                        </a>
                      )}
                      {whatsappHref && (
                        <a
                          className="btn btn-secondary btn-sm"
                          href={whatsappHref}
                          target="_blank"
                          rel="noreferrer"
                        >
                          WhatsApp
                        </a>
                      )}
                      {item.email && (
                        <a className="btn btn-secondary btn-sm" href={`mailto:${item.email}`}>
                          Email
                        </a>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEditClient(item)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => toggleClientInteractions(item.id)}
                        aria-expanded={expanded}
                      >
                        {expanded ? "Hide activity" : "Activity"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy || busyClientId !== null}
                        onClick={() => void handleDeleteClient(item)}
                      >
                        {busy ? "Removing…" : "Remove"}
                      </button>
                    </div>
                  </div>
                  <dl className="agent-client-facts">
                    {item.phone && (
                      <div>
                        <dt>Phone</dt>
                        <dd>
                          <a href={`tel:${item.phone}`}>{item.phone}</a>
                        </dd>
                      </div>
                    )}
                    {item.email && (
                      <div>
                        <dt>Email</dt>
                        <dd>
                          <a href={`mailto:${item.email}`}>{item.email}</a>
                        </dd>
                      </div>
                    )}
                    {item.property_interest && (
                      <div>
                        <dt>Interest</dt>
                        <dd>{item.property_interest}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Updated</dt>
                      <dd>{formatDateTime(item.updated_at)}</dd>
                    </div>
                  </dl>
                  {item.notes && <p className="agent-client-notes">{item.notes}</p>}

                  {expanded && (
                    <div className="agent-interactions">
                      <h4>Recent interactions</h4>
                      {clientInteractions.length > 0 ? (
                        <ul className="agent-interaction-list">
                          {clientInteractions.map((interaction) => (
                            <li key={interaction.id}>
                              <span className="ws-pill ws-pill-muted">
                                {CLIENT_INTERACTION_TYPES.find(
                                  (type) => type.value === interaction.interaction_type,
                                )?.label ?? interaction.interaction_type}
                              </span>
                              <p>{interaction.summary}</p>
                              <time dateTime={interaction.occurred_at}>
                                {formatDateTime(interaction.occurred_at)}
                              </time>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="ws-discovery-empty">No interactions recorded yet.</p>
                      )}
                      <form
                        className="agent-interaction-form"
                        onSubmit={(event) => void submitInteraction(event, item.id)}
                      >
                        <label>
                          <span>Type</span>
                          <CustomSelect
                            value={interactionType}
                            options={INTERACTION_TYPE_OPTIONS}
                            onChange={(value) =>
                              setInteractionType(value as ClientInteractionType)
                            }
                            ariaLabel="Interaction type"
                          />
                        </label>
                        <label className="agent-form-wide">
                          <span>Summary</span>
                          <input
                            value={interactionSummary}
                            onChange={(event) => setInteractionSummary(event.target.value)}
                            maxLength={1000}
                            required
                            placeholder="e.g. Called about 2-bedroom in Lekki"
                          />
                        </label>
                        {interactionError && (
                          <p className="ws-banner ws-banner-error" role="alert">
                            {interactionError}
                          </p>
                        )}
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={savingInteraction}
                        >
                          {savingInteraction ? "Saving interaction…" : "Log interaction"}
                        </button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sd-empty">
            <strong>{clients.length === 0 ? "No clients yet" : "No clients match this search"}</strong>
            <p>
              {clients.length === 0
                ? "Add a client to track their interests, stage and interactions."
                : "Try a different name, stage or keyword."}
            </p>
          </div>
        )}
      </section>

      <section className="ws-section" id="agent-inspections" aria-labelledby="agent-inspections-title" hidden={workspaceRole !== "agent"}>
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">INSPECTION BOOKINGS</p>
            <h2 id="agent-inspections-title">Inspections</h2>
            <p>Track upcoming, confirmed, completed and cancelled property inspections.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setBookingFormOpen((current) => !current);
              setBookingFormError("");
            }}
            aria-expanded={bookingFormOpen}
          >
            <PlusIcon width={15} height={15} />
            Book inspection
          </button>
        </div>

        {bookingActionError && (
          <p className="ws-banner ws-banner-error" role="alert">
            {bookingActionError}
          </p>
        )}

        {bookingFormOpen && (
          <form className="agent-form-card" onSubmit={submitBooking}>
            <div className="agent-form-head">
              <h3>New inspection booking</h3>
              <button
                type="button"
                className="ws-cap-link"
                onClick={() => setBookingFormOpen(false)}
              >
                Cancel
              </button>
            </div>
            {bookingFormError && (
              <p className="ws-banner ws-banner-error" role="alert">
                {bookingFormError}
              </p>
            )}
            {clients.length === 0 ? (
              <p className="ws-note-card">
                Add a client before booking an inspection.
              </p>
            ) : listings.length === 0 ? (
              <p className="ws-note-card">
                Create or manage a listing before booking an inspection.
              </p>
            ) : (
              <div className="agent-form-grid">
                <label>
                  <span>Client</span>
                  <CustomSelect
                    value={bookingClientId}
                    options={clientOptions}
                    onChange={setBookingClientId}
                    placeholder="Choose a client"
                    ariaLabel="Inspection client"
                  />
                </label>
                <label>
                  <span>Property</span>
                  <CustomSelect
                    value={bookingPropertyId}
                    options={propertyOptions}
                    onChange={setBookingPropertyId}
                    placeholder="Choose a property"
                    ariaLabel="Inspection property"
                  />
                </label>
                <label>
                  <span>Date &amp; time</span>
                  <input
                    type="datetime-local"
                    value={bookingScheduledAt}
                    onChange={(event) => setBookingScheduledAt(event.target.value)}
                    required
                  />
                </label>
                <label className="agent-form-wide">
                  <span>Notes</span>
                  <textarea
                    value={bookingNotes}
                    onChange={(event) => setBookingNotes(event.target.value)}
                    maxLength={1000}
                    rows={2}
                  />
                </label>
              </div>
            )}
            {clients.length > 0 && listings.length > 0 && (
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingBooking}>
                {savingBooking ? "Booking inspection…" : "Book inspection"}
              </button>
            )}
          </form>
        )}

        <div className="sd-tabs" role="tablist" aria-label="Inspection status filter">
          {INSPECTION_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              role="tab"
              aria-selected={inspectionFilter === filter.value}
              className="sd-tab"
              onClick={() => setInspectionFilter(filter.value)}
            >
              {filter.label}
              <span className="sd-tab-count">{inspectionCounts[filter.value]}</span>
            </button>
          ))}
        </div>

        <div className="agent-calendar-card" aria-label="Inspection calendar">
          <div className="agent-calendar-head">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))
              }
              aria-label="Previous month"
            >
              ‹
            </button>
            <strong>
              {calendarMonth.toLocaleDateString("en-NG", { month: "long", year: "numeric" })}
            </strong>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))
              }
              aria-label="Next month"
            >
              ›
            </button>
          </div>
          <div className="agent-calendar-weekdays" aria-hidden="true">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="agent-calendar-grid" role="group" aria-label="Days with inspection appointments">
            {calendarCells.map((cell) => {
              const count = bookingsByDay.get(cell.key) ?? 0;
              const selected = selectedCalendarDay === cell.key;
              return (
                <button
                  key={cell.key}
                  type="button"
                  className={`agent-calendar-day${cell.inMonth ? "" : " is-outside"}${selected ? " is-selected" : ""}${count > 0 ? " has-bookings" : ""}`}
                  aria-pressed={selected}
                  aria-label={`${cell.key}${count ? `, ${count} inspection${count === 1 ? "" : "s"}` : ", no inspections"}`}
                  onClick={() => setSelectedCalendarDay((current) => (current === cell.key ? null : cell.key))}
                >
                  <span>{cell.day}</span>
                  {count > 0 && <small>{count}</small>}
                </button>
              );
            })}
          </div>
          <div className="agent-calendar-foot">
            <span>
              {selectedCalendarDay
                ? `Showing inspections on ${selectedCalendarDay}`
                : "Select a day to filter appointments."}
            </span>
            {selectedCalendarDay && (
              <button
                type="button"
                className="ws-cap-link"
                onClick={() => setSelectedCalendarDay(null)}
              >
                Show all days
              </button>
            )}
          </div>
        </div>

        {crmLoading ? (
          <p className="ws-discovery-empty" role="status">
            Loading inspections…
          </p>
        ) : filteredBookings.length > 0 ? (
          <div className="agent-booking-list">
            {filteredBookings.map(({ booking, displayStatus }) => {
              const busy = busyBookingId === booking.id;
              const statusValue = booking.status as InspectionBookingStatus;
              const clientName = booking.client?.full_name ?? booking.client_name;
              const propertyTitle = booking.property?.title ?? booking.property_label ?? "Property not set";
              const propertyLocation = booking.property
                ? [booking.property.area, booking.property.city, booking.property.state]
                    .filter(Boolean)
                    .join(", ")
                : "";
              return (
                <article className="agent-booking-card" key={booking.id}>
                  <div className="agent-booking-head">
                    <div>
                      <h3>{clientName}</h3>
                      <p className="ws-prop-loc">
                        <MapPinIcon width={13} height={13} />
                        {propertyTitle}
                        {propertyLocation ? ` · ${propertyLocation}` : ""}
                      </p>
                      <p className="ws-prop-meta">
                        {formatDateTime(booking.scheduled_at)}
                        {booking.client?.phone ? ` · ${booking.client.phone}` : ""}
                      </p>
                    </div>
                    <span className={statusBadgeClass(displayStatus)}>
                      {displayStatusLabel(displayStatus)}
                    </span>
                  </div>
                  {booking.notes && <p className="agent-client-notes">{booking.notes}</p>}
                  {booking.tenant_user_id && <div className="agent-card-actions"><span className="ws-note-card">Tenant request · {booking.workflow_state.replaceAll("_", " ")}</span><a className="btn btn-secondary btn-sm" href="#inspection-activity-requests">Manage request below</a></div>}
                  <div className="agent-card-actions">
                    {!booking.tenant_user_id && statusValue === "pending" && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy || busyBookingId !== null}
                          onClick={() => void handleBookingStatus(booking, "confirmed")}
                        >
                          <CheckShieldIcon width={14} height={14} />
                          {busy ? "Confirming…" : "Confirm inspection"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || busyBookingId !== null}
                          onClick={() => void handleBookingStatus(booking, "cancelled")}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    {!booking.tenant_user_id && statusValue === "confirmed" && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || busyBookingId !== null}
                          onClick={() => void handleBookingStatus(booking, "completed")}
                        >
                          {busy ? "Updating…" : "Mark completed"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || busyBookingId !== null}
                          onClick={() => void handleBookingStatus(booking, "cancelled")}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sd-empty">
            <strong>
              {bookings.length === 0
                ? "No inspection bookings yet"
                : "No inspections match this filter"}
            </strong>
            <p>
              Book an inspection with one of your saved clients and managed properties.
            </p>
          </div>
        )}

        {nowMs !== null &&
          bookings.some(
            (booking) =>
              booking.status === "pending" &&
              new Date(booking.scheduled_at).getTime() < nowMs,
          ) && (
          <p className="ws-note-card">
            Past pending bookings need your review. Confirm or cancel them from the list.
          </p>
        )}
        <InspectionActivityWorkspace client={client} userId={userId} embedded />
      </section>

      <section className="ws-section" id="agent-interactions" aria-labelledby="agent-interactions-title" hidden={workspaceRole !== "agent"}>
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">CLIENT INTERACTION HISTORY</p>
            <h2 id="agent-interactions-title">Interaction history</h2>
            <p>Calls, WhatsApp chats, meetings and notes recorded for your clients.</p>
          </div>
          <span className="ws-pill ws-pill-muted">{interactions.length} entries</span>
        </div>
        <div className="agent-crm-toolbar">
          <label className="agent-search">
            <SearchIcon width={16} height={16} />
            <span className="sr-only">Search interaction history</span>
            <input
              type="search"
              value={interactionSearch}
              onChange={(event) => setInteractionSearch(event.target.value)}
              placeholder="Search client or interaction summary"
            />
          </label>
          <CustomSelect
            value={interactionTypeFilter}
            options={[
              { value: "all", label: `All types (${interactions.length})` },
              ...INTERACTION_TYPE_OPTIONS,
            ]}
            onChange={(value) => setInteractionTypeFilter(value as "all" | ClientInteractionType)}
            ariaLabel="Filter interactions by type"
            className="agent-stage-select"
          />
        </div>
        <form
          className="agent-form-card"
          onSubmit={(event) => {
            if (!historyClientId) {
              event.preventDefault();
              setInteractionError("Choose a client before logging an interaction.");
              return;
            }
            void submitInteraction(event, historyClientId);
          }}
        >
          <div className="agent-form-head">
            <h3>Record an interaction</h3>
          </div>
          {interactionError && (
            <p className="ws-banner ws-banner-error" role="alert">
              {interactionError}
            </p>
          )}
          <div className="agent-form-grid">
            <label>
              <span>Client</span>
              <CustomSelect
                value={historyClientId}
                options={clientOptions}
                onChange={setHistoryClientId}
                placeholder="Choose a client"
                ariaLabel="Interaction client"
              />
            </label>
            <label>
              <span>Interaction type</span>
              <CustomSelect
                value={interactionType}
                options={INTERACTION_TYPE_OPTIONS}
                onChange={(value) => setInteractionType(value as ClientInteractionType)}
                ariaLabel="Interaction type"
              />
            </label>
            <label className="agent-form-wide">
              <span>Summary</span>
              <input
                value={interactionSummary}
                onChange={(event) => {
                  setInteractionSummary(event.target.value);
                  setInteractionError("");
                }}
                maxLength={1000}
                required
                placeholder="e.g. Called about 2-bedroom in Lekki"
              />
            </label>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={savingInteraction}>
            {savingInteraction ? "Saving interaction…" : "Log interaction"}
          </button>
        </form>
        {crmLoading ? (
          <p className="ws-discovery-empty" role="status">Loading interaction history…</p>
        ) : filteredInteractions.length > 0 ? (
          <ul className="agent-interaction-list agent-history-list">
            {filteredInteractions.map((interaction) => {
              const clientName =
                clients.find((item) => item.id === interaction.client_id)?.full_name ??
                "Deleted client";
              const typeLabel =
                CLIENT_INTERACTION_TYPES.find((type) => type.value === interaction.interaction_type)?.label ??
                interaction.interaction_type;
              return (
                <li key={interaction.id}>
                  <div className="agent-history-head">
                    <strong>{clientName}</strong>
                    <span className="ws-pill ws-pill-muted">{typeLabel}</span>
                  </div>
                  <p>{interaction.summary}</p>
                  <time dateTime={interaction.occurred_at}>{formatDateTime(interaction.occurred_at)}</time>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="sd-empty">
            <strong>{interactions.length === 0 ? "No interactions logged yet" : "No interactions match this filter"}</strong>
            <p>Record calls, WhatsApp conversations, meetings and notes to keep client follow-ups organised.</p>
          </div>
        )}
      </section>

      <section className="ws-section" id="agent-listings" aria-labelledby="agent-listings-title">
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">ACTIVE LISTINGS</p>
            <h2 id="agent-listings-title">Your listings</h2>
            <p>
              Only properties you created, own or are authorized to represent appear here.
            </p>
          </div>
          <Link className="btn btn-primary btn-sm" href="/list-property">
            <PlusIcon width={15} height={15} />
            New listing
          </Link>
        </div>

        <div className="sd-tabs" role="tablist" aria-label="Listing status filter">
          {(["all", "published", "draft", "inactive"] as const).map((tab) => {
            const label =
              tab === "all"
                ? "All"
                : tab === "published"
                  ? "Published"
                  : tab === "draft"
                    ? "Draft / review"
                    : "Inactive";
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={listingTab === tab}
                className="sd-tab"
                onClick={() => setListingTab(tab)}
              >
                {label}
                <span className="sd-tab-count">{listingCounts[tab]}</span>
              </button>
            );
          })}
        </div>

        {listingError && (
          <p className="ws-banner ws-banner-error" role="alert">
            {listingError}
          </p>
        )}
        {listingNotice && (
          <p className="ws-banner ws-banner-success" role="status">
            {listingNotice}
          </p>
        )}
        {mediaError && (
          <p className="ws-banner ws-banner-info" role="status">
            {mediaError}
          </p>
        )}

        {visibleListings.length > 0 ? (
          <div className="ws-prop-grid">
            {visibleListings.map((property) => {
              const media = mediaByProperty[property.id] ?? [];
              const cover = media.find((item) => item.url) ?? null;
              const busy = busyPropertyId === property.id;
              return (
                <article className="ws-prop-card agent-listing-card" key={property.id}>
                  <div className="agent-listing-media">
                    {cover?.url ? (
                      cover.media_type === "video" ? (
                        <video src={cover.url} controls playsInline preload="metadata" aria-label={`${property.title} video preview`} />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover.url} alt={property.title} />
                      )
                    ) : (
                      <span aria-hidden="true">{property.property_type.replaceAll("_", " ")}</span>
                    )}
                    {media.length > 0 && (
                      <span className="agent-listing-media-count">
                        {media.length} {media.length === 1 ? "media item" : "media items"}
                      </span>
                    )}
                  </div>
                  <div className="ws-prop-head">
                    <span
                      className={
                        property.status === "published"
                          ? "ws-pill ws-pill-live"
                          : property.status === "draft" || property.status === "pending_review"
                            ? "ws-pill ws-pill-muted"
                            : "ws-pill ws-pill-warn"
                      }
                    >
                      {property.status.replaceAll("_", " ")}
                    </span>
                    <span className="ws-prop-rel">{property.relationship}</span>
                  </div>
                  <p className="ws-prop-loc">
                    <MapPinIcon width={13} height={13} />
                    {[property.area, property.city, property.state].filter(Boolean).join(", ") ||
                      "Location not specified"}
                  </p>
                  <h3>{property.title}</h3>
                  <p className="ws-prop-price">
                    {formatMinorPrice(Number(property.price_minor), property.currency)}
                    <span> / {property.purpose === "rent" ? "rent" : "sale"}</span>
                  </p>
                  <p className="ws-prop-meta">
                    {property.property_type.replaceAll("_", " ")}
                    {property.bedrooms !== null ? ` · ${property.bedrooms} bed` : ""}
                    {property.bathrooms !== null ? ` · ${property.bathrooms} bath` : ""}
                  </p>
                  <div className="agent-card-actions">
                    {property.status === "published" && (
                      <>
                        <Link className="ws-cap-link" href={`/properties/${property.slug}`}>
                          View live property
                          <ArrowRightIcon width={14} height={14} />
                        </Link>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || busyPropertyId !== null}
                          onClick={() => void handleListingStatusChange(property, "archived")}
                        >
                          {busy ? "Archiving…" : "Archive"}
                        </button>
                      </>
                    )}
                    {property.status === "draft" && (
                      <span className="ws-prop-rel">Private draft · not visible to the public</span>
                    )}
                    {property.status === "archived" && (
                      <span className="ws-prop-rel">Archived listing</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sd-empty">
            <strong>{listingTab === "all" ? "No listings yet" : `No ${listingTab} listings`}</strong>
            <p>Start a listing for a landlord with or without a TrueStay account.</p>
            <Link className="btn btn-primary btn-sm" href="/list-property">
              Start a listing
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>
        )}
      </section>
      {workspaceRole !== "agent" && (
        <InspectionActivityWorkspace client={client} userId={userId} />
      )}
    </>
  );
}
