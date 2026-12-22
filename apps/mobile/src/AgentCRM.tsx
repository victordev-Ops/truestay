import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BOOKING_STATUSES,
  CLIENT_STAGES,
  EMPTY_CRM_STATE,
  addBooking,
  addClient,
  formatBookingTime,
  moveClientStage,
  parseCrmState,
  removeBooking,
  removeClient,
  updateBookingStatus,
  type BookingStatus,
  type ClientStage,
  type CrmState,
} from "./agent-crm-model";

type CrmTab = "clients" | "inspections";

type AgentCRMProps = {
  storageKey: string;
};

function readStorage(storageKey: string): CrmState {
  try {
    return parseCrmState(window.localStorage.getItem(storageKey));
  } catch {
    return EMPTY_CRM_STATE;
  }
}

export function AgentCRM({ storageKey }: AgentCRMProps) {
  const [state, setState] = useState<CrmState>(() => readStorage(storageKey));
  const [activeStage, setActiveStage] = useState<ClientStage>("leads");
  const [activeTab, setActiveTab] = useState<CrmTab>("clients");
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [bookingFormOpen, setBookingFormOpen] = useState(false);

  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientInterest, setClientInterest] = useState("");

  const [bookingClient, setBookingClient] = useState("");
  const [bookingProperty, setBookingProperty] = useState("");
  const [bookingTime, setBookingTime] = useState("");
  const [bookingNotes, setBookingNotes] = useState("");

  useEffect(() => {
    setState(readStorage(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Local preview only. Storage may be unavailable in private mode.
    }
  }, [state, storageKey]);

  const stageClients = useMemo(
    () => state.clients.filter((client) => client.stage === activeStage),
    [activeStage, state.clients],
  );

  const stageBookings = useMemo(
    () =>
      state.bookings
        .filter((booking) => booking.stage === activeStage)
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
    [activeStage, state.bookings],
  );

  function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clientName.trim()) return;
    setState((current) =>
      addClient(current, {
        name: clientName,
        phone: clientPhone,
        propertyInterest: clientInterest,
        stage: activeStage,
      }),
    );
    setClientName("");
    setClientPhone("");
    setClientInterest("");
    setClientFormOpen(false);
  }

  function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bookingClient.trim() || !bookingTime) return;
    const matchedClient =
      stageClients.find(
        (client) =>
          client.name.toLowerCase() === bookingClient.trim().toLowerCase(),
      ) ?? null;
    setState((current) =>
      addBooking(current, {
        stage: activeStage,
        clientId: matchedClient?.id ?? null,
        clientName: bookingClient,
        property: bookingProperty,
        scheduledAt: bookingTime,
        notes: bookingNotes,
      }),
    );
    setBookingClient("");
    setBookingProperty("");
    setBookingTime("");
    setBookingNotes("");
    setBookingFormOpen(false);
  }

  return (
    <section className="mobile-crm" aria-label="Agent client pipeline">
      <div className="mobile-crm-head">
        <div>
          <p className="m-crm-eyebrow">CLIENT PIPELINE</p>
          <h2>Clients &amp; inspections</h2>
        </div>
        <span className="m-crm-preview">Local preview</span>
      </div>

      <div className="m-crm-stages" role="tablist" aria-label="Client pipeline stages">
        {CLIENT_STAGES.map((stage) => {
          const count = state.clients.filter((client) => client.stage === stage.id).length;
          const selected = activeStage === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`m-crm-stage ${selected ? "selected" : ""}`}
              onClick={() => setActiveStage(stage.id)}
            >
              <span>{stage.label}</span>
              <strong>{count}</strong>
            </button>
          );
        })}
      </div>

      <div className="m-crm-panel">
        <div className="m-crm-tabs" role="tablist" aria-label="Stage tools">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "clients"}
            className={activeTab === "clients" ? "selected" : ""}
            onClick={() => setActiveTab("clients")}
          >
            Clients
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "inspections"}
            className={activeTab === "inspections" ? "selected" : ""}
            onClick={() => setActiveTab("inspections")}
          >
            Inspection bookings
            {stageBookings.length > 0 && <span>{stageBookings.length}</span>}
          </button>
        </div>

        {activeTab === "clients" ? (
          <div className="m-crm-body">
            {stageClients.length === 0 ? (
              <p className="m-crm-empty">No clients in this stage yet.</p>
            ) : (
              <ul className="m-crm-list">
                {stageClients.map((client) => (
                  <li className="m-crm-card" key={client.id}>
                    <div className="m-crm-card-top">
                      <div>
                        <strong>{client.name}</strong>
                        {client.propertyInterest && <span>{client.propertyInterest}</span>}
                        {client.phone && <a href={`tel:${client.phone}`}>{client.phone}</a>}
                      </div>
                      <button
                        type="button"
                        className="m-crm-remove"
                        onClick={() => setState((current) => removeClient(current, client.id))}
                        aria-label={`Remove ${client.name}`}
                      >
                        Remove
                      </button>
                    </div>
                    <label className="m-crm-stage-select">
                      <span>Stage</span>
                      <select
                        value={client.stage}
                        onChange={(event) =>
                          setState((current) =>
                            moveClientStage(
                              current,
                              client.id,
                              event.target.value as ClientStage,
                            ),
                          )
                        }
                      >
                        {CLIENT_STAGES.map((stage) => (
                          <option key={stage.id} value={stage.id}>
                            {stage.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            {clientFormOpen ? (
              <form className="m-crm-form" onSubmit={submitClient}>
                <label>
                  Client name
                  <input
                    value={clientName}
                    onChange={(event) => setClientName(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Phone (optional)
                  <input
                    type="tel"
                    inputMode="tel"
                    value={clientPhone}
                    onChange={(event) => setClientPhone(event.target.value)}
                  />
                </label>
                <label>
                  Property interest (optional)
                  <input
                    value={clientInterest}
                    onChange={(event) => setClientInterest(event.target.value)}
                    placeholder="e.g. 2-bedroom in Lekki"
                  />
                </label>
                <div className="m-crm-form-actions">
                  <button
                    type="button"
                    className="m-crm-btn-secondary"
                    onClick={() => setClientFormOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="m-crm-btn-primary">
                    Add client
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="m-crm-add"
                onClick={() => setClientFormOpen(true)}
              >
                + Add client
              </button>
            )}
          </div>
        ) : (
          <div className="m-crm-body">
            {stageBookings.length === 0 ? (
              <p className="m-crm-empty">No inspection bookings in this stage yet.</p>
            ) : (
              <ul className="m-crm-list">
                {stageBookings.map((booking) => (
                  <li className="m-crm-card" key={booking.id}>
                    <div className="m-crm-card-top">
                      <div>
                        <strong>{booking.clientName}</strong>
                        <span>{booking.property || "Property not set"}</span>
                        <span>{formatBookingTime(booking.scheduledAt)}</span>
                        {booking.notes && <span>{booking.notes}</span>}
                      </div>
                      <span className={`m-crm-status ${booking.status}`}>
                        {BOOKING_STATUSES.find((item) => item.id === booking.status)?.label}
                      </span>
                    </div>
                    <div className="m-crm-booking-actions">
                      <label className="m-crm-stage-select">
                        <span>Status</span>
                        <select
                          value={booking.status}
                          onChange={(event) =>
                            setState((current) =>
                              updateBookingStatus(
                                current,
                                booking.id,
                                event.target.value as BookingStatus,
                              ),
                            )
                          }
                        >
                          {BOOKING_STATUSES.map((status) => (
                            <option key={status.id} value={status.id}>
                              {status.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="m-crm-remove"
                        aria-label={`Remove inspection for ${booking.clientName}`}
                        onClick={() =>
                          setState((current) => removeBooking(current, booking.id))
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {bookingFormOpen ? (
              <form className="m-crm-form" onSubmit={submitBooking}>
                <label>
                  Client
                  <input
                    value={bookingClient}
                    onChange={(event) => setBookingClient(event.target.value)}
                    list="m-crm-client-names"
                    required
                  />
                </label>
                <datalist id="m-crm-client-names">
                  {stageClients.map((client) => (
                    <option key={client.id} value={client.name} />
                  ))}
                </datalist>
                <label>
                  Property
                  <input
                    value={bookingProperty}
                    onChange={(event) => setBookingProperty(event.target.value)}
                    placeholder="Property or listing"
                  />
                </label>
                <label>
                  Date &amp; time
                  <input
                    type="datetime-local"
                    value={bookingTime}
                    onChange={(event) => setBookingTime(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Notes (optional)
                  <input
                    value={bookingNotes}
                    onChange={(event) => setBookingNotes(event.target.value)}
                  />
                </label>
                <div className="m-crm-form-actions">
                  <button
                    type="button"
                    className="m-crm-btn-secondary"
                    onClick={() => setBookingFormOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="m-crm-btn-primary">
                    Book inspection
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="m-crm-add"
                onClick={() => setBookingFormOpen(true)}
              >
                + Book inspection
              </button>
            )}

            <p className="m-crm-note">
              Local preview on this device. Fees, QR check-in and syncing will connect when
              the inspection module is approved.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
