"use client";
import { useCallback, useEffect, useState } from "react";
import {
  decideTenantInspection,
  listManagedInspectionRequests,
  type InspectionBookingRow,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import { formatLocalDateTimeInput, validateInspectionProposal } from "@truestay/types";

const money = (minor: number | null) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(
    (minor ?? 0) / 100,
  );
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function InspectionActivityWorkspace({
  client,
  userId,
  embedded = false,
}: {
  client: TrueStaySupabaseClient;
  userId: string;
  embedded?: boolean;
}) {
  const [rows, setRows] = useState<InspectionBookingRow[]>([]);
  const [error, setError] = useState("");
  const [deciding, setDeciding] = useState("");
  const [actionError, setActionError] = useState("");
  const [proposedTimes, setProposedTimes] = useState<Record<string, string>>({});
  const [managerMessages, setManagerMessages] = useState<Record<string, string>>({});
  const [minimumStart, setMinimumStart] = useState("");
  const [maximumEnd, setMaximumEnd] = useState("");

  useEffect(() => {
    const now = Date.now();
    setMinimumStart(formatLocalDateTimeInput(new Date(now + 60_000)));
    setMaximumEnd(formatLocalDateTimeInput(new Date(now + 90 * 24 * 60 * 60 * 1000)));
  }, []);

  const refresh = useCallback(async () => {
    try {
      setRows(await listManagedInspectionRequests(client));
      setError("");
    } catch {
      setError("Inspection activity could not be loaded. Refresh the workspace to try again.");
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30000);
    return () => window.clearInterval(poll);
  }, [refresh]);

  async function decide(
    bookingId: string,
    decision: "accept" | "reject" | "propose_time",
    proposedAt?: string,
  ) {
    if (deciding) return;
    setActionError("");
    let normalizedProposedAt = proposedAt;
    if (decision === "propose_time") {
      const validation = validateInspectionProposal(proposedAt ?? "");
      if (!validation.ok) {
        setActionError(validation.message);
        return;
      }
      normalizedProposedAt = validation.proposedAtIso;
    }
    setDeciding(bookingId);
    try {
      await decideTenantInspection(
        client,
        bookingId,
        decision,
        normalizedProposedAt,
        managerMessages[bookingId],
      );
      setProposedTimes((current) => ({ ...current, [bookingId]: "" }));
    } catch (cause) {
      setActionError(
        (cause as { message?: string }).message ?? "The decision could not be saved.",
      );
    }
    await refresh();
    setDeciding("");
  }

  useEffect(() => {
    const channel = client
      .channel(`manager-inspection-activity-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_bookings" }, () => {
        void refresh();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "inspection_booking_events" },
        () => {
          void refresh();
        },
      )
      .subscribe((state) => {
        if (state === "SUBSCRIBED") void refresh();
      });
    return () => {
      void client.removeChannel(channel);
    };
  }, [client, refresh, userId]);

  const content = (
    <>
      <div className="ws-section-head">
        <div>
          <p className="eyebrow">TENANT REQUESTS</p>
          <h3 id={embedded ? "embedded-inspection-activity-title" : "inspection-activity-title"}>
            Inspection requests
          </h3>
          <p>
            Manage tenant-generated requests here without opening a listing: review availability,
            accept, decline or propose a new time, then track payment, QR check-in, GPS verification,
            attendance and escrow settlement.
          </p>
        </div>
        <span className="ws-pill ws-pill-muted">{rows.length} requests</span>
      </div>
      {actionError && (
        <p className="ws-banner ws-banner-error" role="alert">
          {actionError}
        </p>
      )}
      {error && (
        <p className="ws-banner ws-banner-error" role="alert">
          {error}
        </p>
      )}
      {!error && rows.length === 0 && (
        <p className="ws-banner ws-banner-info">No tenant inspection requests yet.</p>
      )}
      <div className="inspection-activity-list">
        {rows.map((row) => (
          <article className="ws-prop-card" key={row.id}>
            <div className="ws-prop-head">
              <strong>{row.property_label ?? "Property inspection"}</strong>
              <span className="ws-pill ws-pill-muted">
                {row.workflow_state.replaceAll("_", " ")}
              </span>
            </div>
            <p>
              {row.workflow_state === "requested" && row.availability_end_at
                ? `Available ${dateLabel(row.scheduled_at)} – ${dateLabel(row.availability_end_at)}`
                : dateLabel(row.scheduled_at)}
            </p>
            <p>
              Tenant payment: {row.payment_state} · Amount: {money(row.total_due_minor)}
            </p>
            {row.proposed_scheduled_at && (
              <p>
                Proposed alternative: {dateLabel(row.proposed_scheduled_at)}
                {row.manager_message ? ` · ${row.manager_message}` : ""}
              </p>
            )}
            {row.manager_message && !row.proposed_scheduled_at && (
              <p>Manager terms: {row.manager_message}</p>
            )}
            <p>
              QR: {row.qr_scanned_at ? "Verified" : "Pending"} · GPS:{" "}
              {row.gps_verified_at ? "Verified" : "Pending"}
            </p>
            <p>
              Attendance: tenant {row.tenant_confirmed_at ? "confirmed" : "pending"}; manager{" "}
              {row.agent_confirmed_at ? "confirmed" : "pending"}
            </p>
            <p>Escrow settlement: {row.settlement_state.replaceAll("_", " ")}</p>
            {row.workflow_state === "requested" && (
              <>
                <textarea
                  value={managerMessages[row.id] ?? ""}
                  maxLength={1000}
                  placeholder="Optional appointment terms or instructions for the tenant"
                  onChange={(event) =>
                    setManagerMessages((current) => ({ ...current, [row.id]: event.target.value }))
                  }
                />
                <div className="agent-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={deciding !== ""}
                    onClick={() => void decide(row.id, "accept")}
                  >
                    {deciding === row.id ? "Saving…" : "Accept"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={deciding !== ""}
                    onClick={() => void decide(row.id, "reject")}
                  >
                    Decline
                  </button>
                </div>
                <div className="agent-card-actions">
                  <label className="agent-inline-field">
                    <span>Propose another time</span>
                    <input
                      type="datetime-local"
                      min={minimumStart}
                      max={maximumEnd}
                      value={proposedTimes[row.id] ?? ""}
                      onChange={(event) =>
                        setProposedTimes((current) => ({ ...current, [row.id]: event.target.value }))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={deciding !== "" || !(proposedTimes[row.id] ?? "")}
                    onClick={() => void decide(row.id, "propose_time", proposedTimes[row.id])}
                  >
                    Propose new time
                  </button>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </>
  );

  if (embedded) {
    return (
      <div id="inspection-activity-requests" className="inspection-activity-embedded" aria-labelledby="embedded-inspection-activity-title">
        {content}
      </div>
    );
  }

  return (
    <section id="inspection-activity-requests" className="ws-section" aria-labelledby="inspection-activity-title">
      {content}
    </section>
  );
}
