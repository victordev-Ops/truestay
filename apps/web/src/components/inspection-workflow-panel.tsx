"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  acceptProposedInspectionTime,
  confirmInspectionAttendance,
  decideTenantInspection,
  getPublicInspectionFeeConfig,
  initializeInspectionPayment,
  issueInspectionQr,
  listManagedInspectionRequests,
  listMyTenantInspections,
  reportInspectionDispute,
  requestTenantInspection,
  scanInspectionQr,
  setPropertyInspectionFee,
  verifyInspectionGps,
  releaseInspectionEscrow,
  type InspectionBookingRow,
} from "@truestay/data-access";
import {
  TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR,
  formatLocalDateTimeInput,
  inspectionTenantStatus,
  parseWholeNairaToMinor,
  pickCurrentInspection,
  validateInspectionProposal,
  validateTenantInspectionWindow,
} from "@truestay/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { InspectionQrScanner } from "@/components/inspection-qr-scanner";
import { QRCodeSVG } from "qrcode.react";

const LIVE_PAYMENTS_ENABLED = process.env.NEXT_PUBLIC_ESCROWPAY_ENABLED === "true";
const money = (minor: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(minor / 100);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function InspectionWorkflowPanel({ propertyId, propertyTitle, triggerOnly = false }: { propertyId: string; propertyTitle: string; triggerOnly?: boolean }) {
  const client = getSupabaseBrowserClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [fee, setFee] = useState(0);
  const [feeAvailable, setFeeAvailable] = useState(false);
  const [isManager, setIsManager] = useState(false);
  const [feeInput, setFeeInput] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [availableUntil, setAvailableUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState("");
  const [tenantBookings, setTenantBookings] = useState<InspectionBookingRow[]>([]);
  const [managedBookings, setManagedBookings] = useState<InspectionBookingRow[]>([]);
  const [exactAddress, setExactAddress] = useState("");
  const [exactCoordinates, setExactCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [qrTokens, setQrTokens] = useState<Record<string, string>>({});
  const [scanTokens, setScanTokens] = useState<Record<string, string>>({});
  const [scannerBookingId, setScannerBookingId] = useState<string | null>(null);
  const [proposedTimes, setProposedTimes] = useState<Record<string, string>>({});
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});
  const [managerMessages, setManagerMessages] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const submittingRef = useRef(false);
  const instanceId = useId();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [minimumStart, setMinimumStart] = useState("");
  const [maximumEnd, setMaximumEnd] = useState("");

  useEffect(() => {
    const now = Date.now();
    setMinimumStart(formatLocalDateTimeInput(new Date(now + 60_000)));
    setMaximumEnd(formatLocalDateTimeInput(new Date(now + 90 * 24 * 60 * 60 * 1000)));
  }, []);

  const refresh = useCallback(async () => {
    if (!client) return;
    const { data } = await client.auth.getUser();
    const id = data.user?.id ?? null;
    setUserId(id);
    if (triggerOnly) {
      const [config, ownRows] = await Promise.all([
        getPublicInspectionFeeConfig(client, propertyId),
        id ? listMyTenantInspections(client, id) : Promise.resolve([]),
      ]);
      setLoaded(true);
      setFee(config.feeMinor);
      setFeeAvailable(config.available);
      setTenantBookings(ownRows.filter((row) => row.property_id === propertyId));
      return;
    }
    if (!id) { setLoaded(true); return; }
    const [feeConfig, tenantRows, agentRows, managerCheck] = await Promise.all([
      getPublicInspectionFeeConfig(client, propertyId),
      listMyTenantInspections(client, id),
      listManagedInspectionRequests(client),
      client.rpc("can_manage_property", { _property_id: propertyId, _user_id: id }),
    ]);
    setLoaded(true);
    setIsManager(Boolean(managerCheck.data));
    setFee(feeConfig.feeMinor);
    setFeeAvailable(feeConfig.available);
    setFeeInput(feeConfig.feeMinor ? String(feeConfig.feeMinor / 100) : "");
    setTenantBookings(tenantRows.filter((row) => row.property_id === propertyId));
    setManagedBookings(agentRows.filter((row) => row.property_id === propertyId));
    const paid = tenantRows.find(
      (row) =>
        row.property_id === propertyId &&
        row.payment_state === "paid" &&
        ["scheduled", "awaiting_confirmation", "ready_for_release"].includes(row.workflow_state),
    );
    if (paid) {
      const { data: privateDetails } = await client.rpc("get_property_contact", { _property_id: propertyId });
      const details = Array.isArray(privateDetails) ? privateDetails[0] : privateDetails;
      if (details?.exact_address) setExactAddress(details.exact_address);
      if (details?.latitude != null && details?.longitude != null) setExactCoordinates({ latitude: Number(details.latitude), longitude: Number(details.longitude) });
    }
  }, [client, propertyId, triggerOnly]);

  useEffect(() => { void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load inspection details.")); }, [refresh]);
  useEffect(() => {
    if (!client) return;
    // Unique topic per instance: supabase-js rejects new listeners on an already subscribed channel.
    if (!userId) return;
    const filter = triggerOnly ? `tenant_user_id=eq.${userId}` : `property_id=eq.${propertyId}`;
    const reload = () => { void refresh().catch(() => undefined); };
    const channel = client.channel(`inspection-web-${propertyId}-${instanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_bookings", filter }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_payment_intents", ...(triggerOnly ? { filter } : {}) }, reload)
      .subscribe((state) => {
        // Also fires after a reconnect, which recovers any events missed while offline.
        if (state === "SUBSCRIBED") reload();
        else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") console.warn("Inspection live updates unavailable; polling instead.", state);
      });
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh().catch(() => undefined);
    }, 15000);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh().catch(() => undefined); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void client.removeChannel(channel);
    };
  }, [client, propertyId, refresh, userId, triggerOnly, instanceId]);

  const latestTenantBooking = useMemo(() => pickCurrentInspection(tenantBookings), [tenantBookings]);
  const status = inspectionTenantStatus(latestTenantBooking);

  useEffect(() => {
    if (!modalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !submittingRef.current) setModalOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [modalOpen, busy]);

  function closeModal() {
    if (busy || submittingRef.current) return;
    setModalOpen(false);
    setModalError("");
  }

  async function run(action: () => Promise<unknown>, success: string): Promise<boolean> {
    setBusy(true); setError(""); setMessage("");
    try {
      await action();
      setMessage(success);
      try {
        await refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "The action was saved, but refreshing failed. Reload inspection details.");
      }
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That action could not be completed.");
      return false;
    } finally { setBusy(false); }
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || busy) return;
    if (!client) {
      setModalError("Account services are not configured.");
      return;
    }
    const validation = validateTenantInspectionWindow({
      availableFrom: scheduledAt,
      availableUntil,
    });
    if (!validation.ok) {
      setModalError(validation.message);
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    setModalError("");
    setError("");
    setMessage("");
    try {
      const booking = await requestTenantInspection(client, {
        propertyId,
        availableFrom: validation.availableFromIso,
        availableUntil: validation.availableUntilIso,
        notes,
      });
      if (!booking?.id || booking.property_id !== propertyId) {
        throw new Error("TrueStay did not confirm the inspection booking. Refresh and check your requests before trying again.");
      }
      setTenantBookings((current) => [
        booking,
        ...current.filter((row) => row.id !== booking.id),
      ]);
      setMessage("Inspection request sent to the property manager.");
      setNotes("");
      setScheduledAt("");
      setAvailableUntil("");
      setModalOpen(false);
      try {
        await refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Request sent, but refreshing inspection details failed. Use Reload inspection details.");
      }
    } catch (cause) {
      setModalError(cause instanceof Error ? cause.message : "Your inspection request could not be sent. Check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function saveFee(event: FormEvent) {
    event.preventDefault();
    if (!client || busy) return;
    const amountMinor = feeAvailable ? parseWholeNairaToMinor(feeInput) : 0;
    if (amountMinor === null) {
      setError("Enter a valid whole-naira inspection fee.");
      return;
    }
    if (amountMinor > 100_000_000) {
      setError("The inspection fee cannot exceed ₦1,000,000.");
      return;
    }
    await run(
      () => setPropertyInspectionFee(client, propertyId, feeAvailable, amountMinor),
      "Inspection fee availability saved.",
    );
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

  async function scanQr(bookingId: string, token = scanTokens[bookingId] ?? "") {
    if (!client) return;
    await run(async () => { await scanInspectionQr(client, bookingId, token); await verifyInspectionGps(client, bookingId); }, "QR and GPS location verified.");
  }

  async function proposeTime(booking: InspectionBookingRow) {
    if (!client) return;
    const validation = validateInspectionProposal(proposedTimes[booking.id] ?? "");
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    await run(
      () => decideTenantInspection(client, booking.id, "propose_time", validation.proposedAtIso, managerMessages[booking.id]),
      "Alternative time proposed.",
    );
  }

  if (!client) return <section className="detail-inspection-panel"><h2>Book an inspection</h2><p>Account services are not configured.</p></section>;

  return <section className={`detail-inspection-panel${triggerOnly ? " inspection-trigger-only" : ""}`} aria-labelledby="inspection-panel-title">
    {!triggerOnly && <div className="detail-inspection-heading"><div><span className="detail-eyebrow">PROPERTY VISIT</span><h2 id="inspection-panel-title">Book an inspection</h2><p>Request a visit for {propertyTitle}, agree on a time with the property manager, then complete your visit with a verified check-in.</p></div></div>}
    {!userId ? <><button type="button" className="btn btn-primary detail-inspection-open" disabled>Book an Inspection</button><p className="detail-inspection-note">Sign in to request an inspection.</p></> : <>
      <button type="button" className="btn btn-primary detail-inspection-open" aria-live="polite" disabled={busy || !loaded || status.action === "none" || (status.action === "pay" && !LIVE_PAYMENTS_ENABLED)} onClick={() => { if (status.action === "request") { setModalError(""); setModalOpen(true); } else if (status.action === "pay" && latestTenantBooking) void startPayment(latestTenantBooking.id); }}>{busy ? "Please wait…" : loaded ? status.label : "Checking status…"}</button>
      {modalOpen && createPortal(<div className="inspection-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
        <section className="inspection-modal-card" role="dialog" aria-modal="true" aria-labelledby="inspection-modal-title">
          <div className="inspection-modal-heading"><h3 id="inspection-modal-title">Book an Inspection</h3><button type="button" className="btn btn-secondary" disabled={busy} onClick={closeModal}>Close</button></div>
      <form className="detail-inspection-form" onSubmit={submitRequest} noValidate>
        <label>Available from<input type="datetime-local" required min={minimumStart} value={scheduledAt} onChange={(e) => { setScheduledAt(e.target.value); setModalError(""); if (availableUntil && availableUntil <= e.target.value) setAvailableUntil(""); }} /></label>
        <label>Available until<input type="datetime-local" required min={scheduledAt || minimumStart} max={maximumEnd} value={availableUntil} onChange={(e) => { setAvailableUntil(e.target.value); setModalError(""); }} /></label>
        <label>Note for the property manager (optional)<textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Add a short note about your preferred visit." /></label>
        {modalError && <p className="feed-message feed-error" role="alert" aria-live="assertive">{modalError}</p>}
        <div className="detail-inspection-fees"><div><span>Listing manager inspection fee</span><strong>{feeAvailable ? money(fee) : "Not charged"}</strong></div><div><span>TrueStay platform fee</span><strong>{money(TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)}</strong></div><div className="detail-inspection-total"><span>Total due after acceptance</span><strong>{money((feeAvailable ? fee : 0) + TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)}</strong></div></div>
        <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "Sending request…" : "Request inspection"}</button>
      </form>
        </section>
      </div>, document.body)}
      {latestTenantBooking && <div className="detail-inspection-booking"><h3>Your latest request</h3><p><strong>{status.label}</strong> · {latestTenantBooking.workflow_state === "requested" && latestTenantBooking.availability_end_at ? `Available ${dateLabel(latestTenantBooking.scheduled_at)} – ${dateLabel(latestTenantBooking.availability_end_at)}` : dateLabel(latestTenantBooking.scheduled_at)}</p>{latestTenantBooking.manager_message && <p className="detail-inspection-note">Manager&apos;s appointment terms: {latestTenantBooking.manager_message}</p>}
        {latestTenantBooking.workflow_state === "proposed" && latestTenantBooking.proposed_scheduled_at && <><p>Alternative time: {dateLabel(latestTenantBooking.proposed_scheduled_at)}</p><button className="btn btn-primary" disabled={busy} onClick={() => void run(() => acceptProposedInspectionTime(client, latestTenantBooking.id), "Alternative inspection time accepted.")}>Accept new time</button></>}
        {status.action === "pay" && <><p>Listing manager fee {money(latestTenantBooking.agent_fee_minor ?? 0)} + TrueStay fee {money(TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)} = <strong>{money(latestTenantBooking.total_due_minor ?? 0)}</strong></p>{LIVE_PAYMENTS_ENABLED ? <button className="btn btn-primary" disabled={busy} onClick={() => void startPayment(latestTenantBooking.id)}>Pay securely with EscrowPay (bank transfer)</button> : <p className="detail-inspection-note">EscrowPay checkout is not enabled yet. Do not transfer money manually for this booking.</p>}</>}
        {latestTenantBooking.payment_state === "paid" && ["scheduled", "awaiting_confirmation", "ready_for_release"].includes(latestTenantBooking.workflow_state) && <><p>Payment verified and held by EscrowPay. The exact inspection location is now available for this booking.</p>{latestTenantBooking.workflow_state === "scheduled" && <><button className="btn btn-primary" disabled={busy} onClick={() => void issueQr(latestTenantBooking.id)}>Generate inspection QR</button>{qrTokens[latestTenantBooking.id] && <div className="detail-inspection-token"><span>Show this one-time check-in code to the assigned agent</span><QRCodeSVG value={qrTokens[latestTenantBooking.id]} size={220} level="H" includeMargin /> <code>{qrTokens[latestTenantBooking.id]}</code></div>}</>}{exactAddress && <p>Private inspection address: <strong>{exactAddress}</strong></p>}{exactCoordinates && <p>Private GPS pin: {exactCoordinates.latitude.toFixed(6)}, {exactCoordinates.longitude.toFixed(6)} · <a href={`https://www.google.com/maps/dir/?api=1&destination=${exactCoordinates.latitude},${exactCoordinates.longitude}`} target="_blank" rel="noreferrer">Open directions</a></p>}</>}
        {latestTenantBooking.gps_verified_at && latestTenantBooking.tenant_confirmed_at === null && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => confirmInspectionAttendance(client, latestTenantBooking.id), "Your attendance confirmation was recorded.")}>Confirm inspection took place</button>}
        {latestTenantBooking.workflow_state === "ready_for_release" && <p className="detail-inspection-note">Both parties confirmed attendance. The booking is eligible for EscrowPay release; the listing manager can now submit the release request.</p>}
        {latestTenantBooking.payment_state === "paid" && !["disputed", "completed"].includes(latestTenantBooking.workflow_state) && <div className="detail-inspection-dispute"><input value={disputeReasons[latestTenantBooking.id] ?? ""} onChange={(e) => setDisputeReasons((current) => ({ ...current, [latestTenantBooking.id]: e.target.value }))} placeholder="Describe a no-show or inspection dispute" /><button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => reportInspectionDispute(client, latestTenantBooking.id, disputeReasons[latestTenantBooking.id] ?? ""), "Dispute recorded. Settlement is blocked.")}>Report a problem</button></div>}
      </div>}
      {!triggerOnly && isManager && <div className="detail-inspection-manager"><h3>Property inspection settings</h3><form onSubmit={saveFee}><label><input type="checkbox" checked={feeAvailable} onChange={(e) => setFeeAvailable(e.target.checked)} /> Inspection fee is available</label>{feeAvailable && <label>Inspection fee (₦)<input type="number" min="0" max="1000000" step="1" value={feeInput} onChange={(e) => setFeeInput(e.target.value)} required /></label>}<p>{feeAvailable ? "Tenant pays this fee plus TrueStay's ₦1,000 commission." : "No manager inspection fee. Tenant pays only TrueStay's ₦1,000 commission."}</p><button className="btn btn-secondary" disabled={busy} type="submit">{busy ? "Saving…" : "Save inspection fee settings"}</button></form>
        <h3>Incoming inspection requests</h3>{managedBookings.length === 0 ? <p>No requests for this property yet.</p> : managedBookings.map((booking) => <article className="detail-inspection-request" key={booking.id}><strong>{booking.workflow_state === "requested" && booking.availability_end_at ? `Available ${dateLabel(booking.scheduled_at)} – ${dateLabel(booking.availability_end_at)}` : dateLabel(booking.scheduled_at)}</strong><span>{booking.workflow_state.replaceAll("_", " ")}</span><p>Tenant fee total: {money(booking.total_due_minor ?? 0)}</p>{booking.workflow_state === "requested" && <div className="detail-inspection-actions"><textarea value={managerMessages[booking.id] ?? ""} maxLength={1000} placeholder="Optional appointment terms or instructions for the tenant" onChange={(e) => setManagerMessages((current) => ({ ...current, [booking.id]: e.target.value }))} /><button className="btn btn-primary" disabled={busy} onClick={() => void run(() => decideTenantInspection(client, booking.id, "accept", undefined, managerMessages[booking.id]), "Inspection accepted.")}>Accept</button><button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => decideTenantInspection(client, booking.id, "reject", undefined, managerMessages[booking.id]), "Request rejected.")}>Reject</button><input type="datetime-local" min={minimumStart} max={maximumEnd} value={proposedTimes[booking.id] ?? ""} onChange={(e) => setProposedTimes((current) => ({ ...current, [booking.id]: e.target.value }))} /><button className="btn btn-secondary" disabled={busy || !proposedTimes[booking.id]} onClick={() => void proposeTime(booking)}>Propose time</button></div>}{booking.payment_state === "paid" && booking.qr_scanned_at === null && <div className="detail-inspection-actions"><input value={scanTokens[booking.id] ?? ""} onChange={(e) => setScanTokens((current) => ({ ...current, [booking.id]: e.target.value }))} placeholder="Enter tenant's QR token" /><button className="btn btn-primary" disabled={busy || !(scanTokens[booking.id] ?? "").trim()} onClick={() => void scanQr(booking.id)}>Verify check-in code</button><button className="btn btn-secondary" disabled={busy} onClick={() => setScannerBookingId(booking.id)}>Open camera scanner</button></div>}{scannerBookingId === booking.id && <InspectionQrScanner onClose={() => setScannerBookingId(null)} onScan={(token) => { setScannerBookingId(null); setScanTokens((current) => ({ ...current, [booking.id]: token })); void scanQr(booking.id, token); }} />}{booking.qr_scanned_at && !booking.gps_verified_at && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => verifyInspectionGps(client, booking.id), "GPS proximity verified.")}>Verify GPS location</button>}{booking.gps_verified_at && !booking.agent_confirmed_at && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => confirmInspectionAttendance(client, booking.id), "Your attendance confirmation was recorded.")}>Confirm inspection took place</button>}{booking.workflow_state === "ready_for_release" && booking.settlement_state !== "paid" && <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => releaseInspectionEscrow(client, booking.id), "Escrow release request submitted to EscrowPay.")}>Release escrow to recipient(s)</button>}</article>)}</div>}
    </>}
    {message && <p className="feed-message" role="status">{message}</p>}{error && <div className="feed-message feed-error" role="alert">
      <p>{error}</p>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => {
        setError("");
        void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Inspection details are still unavailable. Check your connection and try again."));
      }}>Reload inspection details</button>
    </div>}
  </section>;
}
