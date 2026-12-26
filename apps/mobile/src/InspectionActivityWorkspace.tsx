import { useCallback, useEffect, useState } from "react";
import { decideTenantInspection, listManagedInspectionRequests, type InspectionBookingRow, type TrueStaySupabaseClient } from "@truestay/data-access";
const money = (minor: number | null) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format((minor ?? 0) / 100);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
export function InspectionActivityWorkspace({ client, userId }: { client: TrueStaySupabaseClient; userId: string }) {
  const [rows, setRows] = useState<InspectionBookingRow[]>([]);
  const [error, setError] = useState("");
  const [deciding, setDeciding] = useState("");
  const [actionError, setActionError] = useState("");
  const refresh = useCallback(async () => { try { setRows(await listManagedInspectionRequests(client)); setError(""); } catch { setError("Inspection activity could not be loaded."); } }, [client,userId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    return () => window.clearInterval(poll);
  }, [refresh]);
  async function decide(bookingId: string, decision: "accept" | "reject") {
    setDeciding(bookingId); setActionError("");
    try { await decideTenantInspection(client, bookingId, decision); }
    catch (cause) { setActionError((cause as { message?: string }).message ?? "The decision could not be saved."); }
    await refresh(); setDeciding("");
  }
  useEffect(() => {
    const channel = client.channel(`mobile-manager-inspections-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_bookings" }, () => { void refresh(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_booking_events" }, () => { void refresh(); })
      .subscribe((state) => { if (state === "SUBSCRIBED") void refresh(); });
    return () => { void client.removeChannel(channel); };
  }, [client,refresh,userId]);
  return <section className="ws-section" aria-labelledby="mobile-inspection-activity-title">
    <div className="ws-section-head"><div><p className="eyebrow">BOOKING ACTIVITY</p><h2 id="mobile-inspection-activity-title">Inspection requests</h2><p>Live progress for tenant bookings and inspection check-ins.</p></div><span className="ws-pill ws-pill-muted">{rows.length}</span></div>
    {actionError && <p className="ws-banner ws-banner-error" role="alert">{actionError}</p>}
    {error && <p className="ws-banner ws-banner-error" role="alert">{error}</p>}
    {!error && rows.length===0 && <p className="ws-banner ws-banner-info">No tenant inspection requests yet.</p>}
    {rows.map((row) => { return <article className="ws-prop-card" key={row.id}>
      <div className="ws-prop-head"><strong>{row.property_label ?? "Property inspection"}</strong><span className="ws-pill ws-pill-muted">{row.workflow_state.replaceAll("_"," ")}</span></div>
      <p>{row.workflow_state === "requested" && row.availability_end_at ? `Available ${dateLabel(row.scheduled_at)} – ${dateLabel(row.availability_end_at)}` : dateLabel(row.scheduled_at)}</p><p>Payment: {row.payment_state} · {money(row.total_due_minor)}</p>{row.manager_message && <p>Manager terms: {row.manager_message}</p>}
      <p>QR: {row.qr_scanned_at ? "Verified" : "Pending"} · GPS: {row.gps_verified_at ? "Verified" : "Pending"}</p>
      <p>Attendance: tenant {row.tenant_confirmed_at ? "confirmed" : "pending"}; manager {row.agent_confirmed_at ? "confirmed" : "pending"}</p>
      <p>Escrow: {row.settlement_state.replaceAll("_"," ")}</p>
      {row.workflow_state === "requested" && <div className="agent-card-actions"><button type="button" className="btn btn-primary" disabled={deciding !== ""} onClick={() => void decide(row.id, "accept")}>{deciding === row.id ? "Saving…" : "Accept"}</button><button type="button" className="btn btn-secondary" disabled={deciding !== ""} onClick={() => void decide(row.id, "reject")}>Decline</button></div>}
      </article>; })}
  </section>;
}
