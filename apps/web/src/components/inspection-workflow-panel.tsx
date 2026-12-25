"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  acceptProposedInspectionTime,
  confirmInspectionAttendance,
  decideTenantInspection,
  getPublicInspectionFee,
  initializeInspectionPayment,
  issueInspectionQr,
  listManagedInspectionRequests,
  listMyTenantInspections,
  reportInspectionDispute,
  requestTenantInspection,
  scanInspectionQr,
  setPropertyInspectionFee,
  type InspectionBookingRow,
} from "@truestay/data-access";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

const LIVE_PAYMENTS_ENABLED = process.env.NEXT_PUBLIC_INSPECTION_PAYMENTS_ENABLED === "true" && process.env.NEXT_PUBLIC_FLW_SETTLEMENT_APPROVED === "true";
const money = (minor: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(minor / 100);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function InspectionWorkflowPanel({ propertyId, propertyTitle, triggerOnly = false }: { propertyId: string; propertyTitle: string; triggerOnly?: boolean }) {
  const client = getSupabaseBrowserClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [feeInput, setFeeInput] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [notes, setNotes] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [tenantBookings, setTenantBookings] = useState<InspectionBookingRow[]>([]);
  const [managedBookings, setManagedBookings] = useState<InspectionBookingRow[]>([]);
  const [exactAddress, setExactAddress] = useState("");
  const [exactCoordinates, setExactCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [qrTokens, setQrTokens] = useState<Record<string, string>>({});
  const [scanTokens, setScanTokens] = useState<Record<string, string>>({});
  const [proposedTimes, setProposedTimes] = useState<Record<string, string>>({});
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!client) return;
    const { data } = await client.auth.getUser();
    const id = data.user?.id ?? null;
    setUserId(id);
    if (!id) return;
    if (triggerOnly) { setFee(await getPublicInspectionFee(client, propertyId)); return; }
    const [publicFee, tenantRows, agentRows, managerCheck] = await Promise.all([
      getPublicInspectionFee(client, propertyId),
      listMyTenantInspections(client, id),
      listManagedInspectionRequests(client, id),
      client.rpc("can_manage_property", { _property_id: propertyId, _user_id: id }),
    ]);
    setIsManager(Boolean(managerCheck.data));
    setFee(publicFee);
    setFeeInput(publicFee === null ? "" : String(publicFee / 100));
    setTenantBookings(tenantRows.filter((row) => row.property_id === propertyId));
    setManagedBookings(agentRows.filter((row) => row.property_id === propertyId));
    const paid = tenantRows.find((row) => row.property_id === propertyId && row.payment_state === "paid" && row.workflow_state === "scheduled");
    if (paid) {
      const { data: privateDetails } = await client.rpc("get_property_contact", { _property_id: propertyId });
      const details = Array.isArray(privateDetails) ? privateDetails[0] : privateDetails;
      if (details?.exact_address) setExactAddress(details.exact_address);
      if (details?.latitude != null && details?.longitude != null) setExactCoordinates({ latitude: Number(details.latitude), longitude: Number(details.longitude) });
    }
  }, [client, propertyId, triggerOnly]);

  useEffect(() => { void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load inspection details.")); }, [refresh]);

  const latestTenantBooking = useMemo(() => tenantBookings[0] ?? null, [tenantBookings]);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage(success); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "That action could not be completed."); }
    finally { setBusy(false); }
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    if (!client || !scheduledAt) return;
    await run(() => requestTenantInspection(client, { propertyId, scheduledAt, notes }), "Inspection request sent to the property manager.");
    setNotes("");
    setModalOpen(false);
  }

  async function saveFee(event: FormEvent) {
    event.preventDefault();
    if (!client) return;
    const amount = Number(feeInput);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) { setError("Enter a valid fee in naira."); return; }
    await run(() => setPropertyInspectionFee(client, propertyId, Math.round(amount * 100)), "Inspection fee saved.");
  }

  async function startPayment(bookingId: string) {
    if (!client) return;
    await run(async () => {
      const result = await initializeInspectionPayment(client, bookingId);
      window.location.assign(result.checkoutUrl);
    }, "Opening secure checkout…");
  }

  async function issueQr(bookingId: string) {
    if (!client) return;
    await run(async () => { const result = await issueInspectionQr(client, bookingId); setQrTokens((current) => ({ ...current, [bookingId]: result.token })); }, "Inspection QR issued. It expires in 10 minutes.");
  }

  async function scanQr(bookingId: string) {
    if (!client) return;
    await run(() => scanInspectionQr(client, bookingId, scanTokens[bookingId] ?? ""), "Inspection QR verified.");
  }

  if (!client) return <section className="detail-inspection-panel"><h2>Book an inspection</h2><p>Account services are not configured.</p></section>;

  return <section className={`detail-inspection-panel${triggerOnly ? " inspection-trigger-only" : ""}`} aria-labelledby="inspection-panel-title">
    {!triggerOnly && <div className="detail-inspection-heading"><div><span className="detail-eyebrow">PROPERTY VISIT</span><h2 id="inspection-panel-title">Book an inspection</h2><p>Request a visit for {propertyTitle}, agree on a time with the property manager, then complete your visit with a verified check-in.</p></div></div>}
    {!userId ? <><button type="button" className="btn btn-primary detail-inspection-open" disabled>Book an Inspection</button><p className="detail-inspection-note">Sign in to request an inspection.</p></> : <>
      <button type="button" className="btn btn-primary detail-inspection-open" onClick={() => setModalOpen(true)}>Book an Inspection</button>
      {modalOpen && <div className="inspection-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="inspection-modal-card" role="dialog" aria-modal="true" aria-labelledby="inspection-modal-title">
          <div className="inspection-modal-heading"><h3 id="inspection-modal-title">Book an Inspection</h3><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Close</button></div>
      <form className="detail-inspection-form" onSubmit={submitRequest}>
        <label>Preferred inspection date and time<input type="datetime-local" required min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)} value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /></label>
        <label>Note for the property manager (optional)<textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Add a short note about your preferred visit." /></label>
        <div className="detail-inspection-fees"><div><span>Agent inspection fee</span><strong>{fee === null ? "Not configured" : money(fee)}</strong></div><div><span>TrueStay platform fee</span><strong>₦1,000</strong></div><div className="detail-inspection-total"><span>Total due after acceptance</span><strong>{fee === null ? "—" : money(fee + 100000)}</strong></div></div>
        <button className="btn btn-primary" disabled={busy || fee === null} type="submit">{busy ? "Please wait…" : "Request inspection"}</button>
      </form>
        </section>
      </div>}
      {!triggerOnly && latestTenantBooking && <div className="detail-inspection-booking"><h3>Your latest request</h3><p><strong>{latestTenantBooking.workflow_state.replaceAll("_", " ")}</strong> · {dateLabel(latestTenantBooking.scheduled_at)}</p>
        {latestTenantBooking.workflow_state === "proposed" && latestTenantBooking.proposed_scheduled_at && <><p>Alternative time: {dateLabel(latestTenantBooking.proposed_scheduled_at)}</p><button className="btn btn-primary" disabled={busy} onClick={() => void run(() => acceptProposedInspectionTime(client, latestTenantBooking.id), "Alternative inspection time accepted.")}>Accept new time</button></>}
        {latestTenantBooking.workflow_state === "accepted_awaiting_payment" && <><p>Agent fee {money(latestTenantBooking.agent_fee_minor ?? 0)} + TrueStay fee ₦1,000 = <strong>{money(latestTenantBooking.total_due_minor ?? 0)}</strong></p>{LIVE_PAYMENTS_ENABLED ? <button className="btn btn-primary" disabled={busy} onClick={() => void startPayment(latestTenantBooking.id)}>Pay securely with Flutterwave</button> : <p className="detail-inspection-note">Payments are currently disabled while Flutterwave credentials and settlement approval are pending. Do not transfer money manually for this booking.</p>}</>}
        {latestTenantBooking.payment_state === "paid" && latestTenantBooking.workflow_state === "scheduled" && <><p>Payment verified. Settlement is not enabled; no agent payout has been made.</p><button className="btn btn-primary" disabled={busy} onClick={() => void issueQr(latestTenantBooking.id)}>Generate inspection QR</button>{qrTokens[latestTenantBooking.id] && <div className="detail-inspection-token"><span>Show this one-time check-in code to the assigned agent</span><code>{qrTokens[latestTenantBooking.id]}</code></div>}{exactAddress && <p>Private inspection address: <strong>{exactAddress}</strong></p>}{exactCoordinates && <p>Private GPS pin: {exactCoordinates.latitude.toFixed(6)}, {exactCoordinates.longitude.toFixed(6)} · <a href={`https://www.google.com/maps/dir/?api=1&destination=${exactCoordinates.latitude},${exactCoordinates.longitude}`} target="_blank" rel="noreferrer">Open directions</a></p>}</>}
        {latestTenantBooking.qr_scanned_at && latestTenantBooking.tenant_confirmed_at === null && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => confirmInspectionAttendance(client, latestTenantBooking.id), "Your attendance confirmation was recorded.")}>Confirm inspection took place</button>}
        {latestTenantBooking.workflow_state === "ready_for_release" && <p className="detail-inspection-note">Both parties confirmed attendance. Settlement remains disabled pending Flutterwave approval.</p>}
        {latestTenantBooking.payment_state === "paid" && !["disputed", "completed"].includes(latestTenantBooking.workflow_state) && <div className="detail-inspection-dispute"><input value={disputeReasons[latestTenantBooking.id] ?? ""} onChange={(e) => setDisputeReasons((current) => ({ ...current, [latestTenantBooking.id]: e.target.value }))} placeholder="Describe a no-show or inspection dispute" /><button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => reportInspectionDispute(client, latestTenantBooking.id, disputeReasons[latestTenantBooking.id] ?? ""), "Dispute recorded. Settlement is blocked.")}>Report a problem</button></div>}
      </div>}
      {!triggerOnly && isManager && <div className="detail-inspection-manager"><h3>Property inspection settings</h3><form onSubmit={saveFee}><label>Inspection fee (₦)<input type="number" min="0" step="1" value={feeInput} onChange={(e) => setFeeInput(e.target.value)} required /></label><button className="btn btn-secondary" disabled={busy} type="submit">Save inspection fee</button></form>
        <h3>Incoming inspection requests</h3>{managedBookings.length === 0 ? <p>No requests for this property yet.</p> : managedBookings.map((booking) => <article className="detail-inspection-request" key={booking.id}><strong>{dateLabel(booking.scheduled_at)}</strong><span>{booking.workflow_state.replaceAll("_", " ")}</span><p>Tenant fee total: {money(booking.total_due_minor ?? 0)}</p>{booking.workflow_state === "requested" && <div className="detail-inspection-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void run(() => decideTenantInspection(client, booking.id, "accept"), "Inspection accepted.")}>Accept</button><button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => decideTenantInspection(client, booking.id, "reject"), "Request rejected.")}>Reject</button><input type="datetime-local" value={proposedTimes[booking.id] ?? ""} onChange={(e) => setProposedTimes((current) => ({ ...current, [booking.id]: e.target.value }))} /><button className="btn btn-secondary" disabled={busy || !proposedTimes[booking.id]} onClick={() => void run(() => decideTenantInspection(client, booking.id, "propose_time", new Date(proposedTimes[booking.id]).toISOString()), "Alternative time proposed.")}>Propose time</button></div>}{booking.payment_state === "paid" && booking.qr_scanned_at === null && <div className="detail-inspection-actions"><input value={scanTokens[booking.id] ?? ""} onChange={(e) => setScanTokens((current) => ({ ...current, [booking.id]: e.target.value }))} placeholder="Enter tenant's QR token" /><button className="btn btn-primary" disabled={busy || !(scanTokens[booking.id] ?? "").trim()} onClick={() => void scanQr(booking.id)}>Verify check-in code</button></div>}{booking.qr_scanned_at && !booking.agent_confirmed_at && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => confirmInspectionAttendance(client, booking.id), "Your attendance confirmation was recorded.")}>Confirm inspection took place</button>}</article>)}</div>}
    </>}
    {message && <p className="feed-message" role="status">{message}</p>}{error && <p className="feed-message feed-error" role="alert">{error}</p>}
  </section>;
}
