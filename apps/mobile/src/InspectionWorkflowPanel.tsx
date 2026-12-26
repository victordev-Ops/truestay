import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { InspectionQrScanner } from "./InspectionQrScanner";
import { QRCodeSVG } from "qrcode.react";
import { Browser } from "@capacitor/browser";
import { Geolocation } from "@capacitor/geolocation";
import {
  acceptProposedInspectionTime, confirmInspectionAttendance, decideTenantInspection,
  getPublicInspectionFeeConfig, listManagedInspectionRequests,
  listMyTenantInspections, reportInspectionDispute, requestTenantInspection,
  setPropertyInspectionFee, verifyInspectionGps, releaseInspectionEscrow, initializeInspectionPayment, scanInspectionQr, type InspectionBookingRow, type TrueStaySupabaseClient,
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

const LIVE_PAYMENTS_ENABLED = import.meta.env.VITE_ESCROWPAY_ENABLED === "true";
const naira = (minor: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(minor / 100);
const when = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function InspectionWorkflowPanel({ client, propertyId, propertyTitle, triggerOnly = false }: { client: TrueStaySupabaseClient | null; propertyId: string; propertyTitle: string; triggerOnly?: boolean }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [fee, setFee] = useState(0);
  const [feeAvailable, setFeeAvailable] = useState(false);
  const [feeInput, setFeeInput] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [availableUntil, setAvailableUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState("");
  const [tenantRows, setTenantRows] = useState<InspectionBookingRow[]>([]);
  const [exactAddress, setExactAddress] = useState("");
  const [exactCoordinates, setExactCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [managerRows, setManagerRows] = useState<InspectionBookingRow[]>([]);
  const [qrTokens, setQrTokens] = useState<Record<string, string>>({});
  const [scanTokens, setScanTokens] = useState<Record<string, string>>({});
  const [scannerBookingId, setScannerBookingId] = useState<string | null>(null);
  const [proposalTimes, setProposalTimes] = useState<Record<string, string>>({});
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
      setTenantRows(ownRows.filter((row) => row.property_id === propertyId));
      return;
    }
    if (!id) { setLoaded(true); return; }
    const [feeConfig, tenants, managers, canManage] = await Promise.all([
      getPublicInspectionFeeConfig(client, propertyId), listMyTenantInspections(client, id),
      listManagedInspectionRequests(client), client.rpc("can_manage_property", { _property_id: propertyId, _user_id: id }),
    ]);
    setFee(feeConfig.feeMinor); setFeeAvailable(feeConfig.available); setFeeInput(feeConfig.feeMinor ? String(feeConfig.feeMinor / 100) : ""); setIsManager(Boolean(canManage.data)); setLoaded(true);
    setTenantRows(tenants.filter((row) => row.property_id === propertyId));
    setManagerRows(managers.filter((row) => row.property_id === propertyId));
    const paidBooking = tenants.find((row) => row.property_id === propertyId && row.payment_state === "paid" && ["scheduled", "awaiting_confirmation", "ready_for_release"].includes(row.workflow_state));
    if (paidBooking) {
      const { data: privateRows } = await client.rpc("get_property_contact", { _property_id: propertyId });
      const privateDetails = Array.isArray(privateRows) ? privateRows[0] : privateRows;
      if (privateDetails?.exact_address) setExactAddress(privateDetails.exact_address);
      if (privateDetails?.latitude != null && privateDetails?.longitude != null) setExactCoordinates({ latitude: Number(privateDetails.latitude), longitude: Number(privateDetails.longitude) });
    } else { setExactAddress(""); setExactCoordinates(null); }
  }, [client, propertyId, triggerOnly]);

  useEffect(() => { void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load inspection bookings.")); }, [refresh]);
  useEffect(() => {
    if (!client) return;
    // Unique topic per instance: supabase-js rejects new listeners on an already subscribed channel.
    if (!userId) return;
    const filter = triggerOnly ? `tenant_user_id=eq.${userId}` : `property_id=eq.${propertyId}`;
    const reload = () => { void refresh().catch(() => undefined); };
    const channel = client.channel(`inspection-mobile-${propertyId}-${instanceId}`)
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
  const latest = pickCurrentInspection(tenantRows);
  const status = inspectionTenantStatus(latest);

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

  async function perform(action: () => Promise<unknown>, success: string): Promise<boolean> {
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
      setError(cause instanceof Error ? cause.message : "Action failed. Please try again.");
      return false;
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || busy) return;
    if (!client) { setModalError("Account services are not configured."); return; }
    const validation = validateTenantInspectionWindow({
      availableFrom: scheduledAt,
      availableUntil,
    });
    if (!validation.ok) { setModalError(validation.message); return; }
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
      setTenantRows((current) => [booking, ...current.filter((row) => row.id !== booking.id)]);
      setMessage("Your inspection request has been sent.");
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
    if (amountMinor === null) { setError("Enter a valid whole-naira inspection fee."); return; }
    if (amountMinor > 100_000_000) { setError("The inspection fee cannot exceed ₦1,000,000."); return; }
    await perform(
      () => setPropertyInspectionFee(client, propertyId, feeAvailable, amountMinor),
      "Inspection fee availability saved.",
    );
  }

  async function verifyGps(bookingId: string) {
    if (!client) return;
    const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    await verifyInspectionGps(client, bookingId, {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyM: Math.ceil(position.coords.accuracy),
    });
  }

  async function proposeTime(row: InspectionBookingRow) {
    if (!client) return;
    const validation = validateInspectionProposal(proposalTimes[row.id] ?? "");
    if (!validation.ok) { setError(validation.message); return; }
    await perform(
      () => decideTenantInspection(client, row.id, "propose_time", validation.proposedAtIso, managerMessages[row.id]),
      "Alternative time sent.",
    );
  }

  if (!client) return <section className={`inspection-mobile-panel${triggerOnly ? " inspection-trigger-only" : ""}`}><h2>Book an inspection</h2><p>Account services are not configured.</p></section>;
  return <section className={`inspection-mobile-panel${triggerOnly ? " inspection-trigger-only" : ""}`}>
    {!triggerOnly && <><span className="inspection-mobile-eyebrow">PROPERTY VISIT</span><h2>Book an inspection</h2><p>Request a visit for {propertyTitle}. The property manager must accept your preferred time before payment.</p></>}
    {!userId ? <><button type="button" className="btn btn-primary inspection-mobile-open" disabled>Book an Inspection</button><p>Sign in to request an inspection.</p></> : <>
      <button type="button" className="btn btn-primary inspection-mobile-open" aria-live="polite" disabled={busy || !loaded || status.action === "none" || (status.action === "pay" && !LIVE_PAYMENTS_ENABLED)} onClick={() => { if (status.action === "request") { setModalError(""); setModalOpen(true); } else if (status.action === "pay" && latest) void perform(async () => { const result = await initializeInspectionPayment(client, latest.id); await Browser.open({ url: result.checkoutUrl }); }, "Opening EscrowPay bank-transfer checkout…"); }}>{busy ? "Please wait…" : loaded ? status.label : "Checking status…"}</button>
      {modalOpen && createPortal(<div className="inspection-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
        <section className="inspection-modal-card" role="dialog" aria-modal="true" aria-labelledby="inspection-mobile-modal-title">
          <div className="inspection-modal-heading"><h3 id="inspection-mobile-modal-title">Book an Inspection</h3><button type="button" className="btn btn-secondary" disabled={busy} onClick={closeModal}>Close</button></div>
      <form onSubmit={submit} className="inspection-mobile-form" noValidate><label>Available from<input type="datetime-local" required value={scheduledAt} min={minimumStart} onChange={(e) => { setScheduledAt(e.target.value); setModalError(""); if (availableUntil && availableUntil <= e.target.value) setAvailableUntil(""); }} /></label><label>Available until<input type="datetime-local" required value={availableUntil} min={scheduledAt || minimumStart} max={maximumEnd} onChange={(e) => { setAvailableUntil(e.target.value); setModalError(""); }} /></label><label>Note (optional)<textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></label>
        {modalError && <p className="inspection-mobile-error" role="alert" aria-live="assertive">{modalError}</p>}
        <div className="inspection-mobile-fees"><span>Listing manager fee <strong>{feeAvailable ? naira(fee) : "Not charged"}</strong></span><span>TrueStay platform fee <strong>{naira(TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)}</strong></span><span>Total <strong>{naira((feeAvailable ? fee : 0) + TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)}</strong></span></div>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Sending request…" : "Request inspection"}</button>
      </form>
        </section>
      </div>, document.body)}
      {latest && <article className="inspection-mobile-card"><h3>Your request · {status.label}</h3><p>{latest.workflow_state === "requested" && latest.availability_end_at ? `Available ${when(latest.scheduled_at)} – ${when(latest.availability_end_at)}` : when(latest.scheduled_at)}</p>{latest.manager_message && <p className="inspection-mobile-note">Manager's appointment terms: {latest.manager_message}</p>}
        {latest.workflow_state === "proposed" && latest.proposed_scheduled_at && <><p>Proposed: {when(latest.proposed_scheduled_at)}</p><button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => acceptProposedInspectionTime(client, latest.id), "New time accepted.")}>Accept proposed time</button></>}
        {status.action === "pay" && <><p>{naira(latest.total_due_minor ?? 0)} total, including {naira(TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR)} TrueStay fee.</p>{LIVE_PAYMENTS_ENABLED ? <button className="btn btn-primary" disabled={busy} onClick={() => void perform(async () => { const result = await initializeInspectionPayment(client, latest.id); await Browser.open({ url: result.checkoutUrl }); }, "Opening EscrowPay bank-transfer checkout…")}>Pay with EscrowPay</button> : <p className="inspection-mobile-note">EscrowPay checkout is not enabled yet. Do not transfer money manually.</p>}</>}
        {latest.payment_state === "paid" && ["scheduled", "awaiting_confirmation", "ready_for_release"].includes(latest.workflow_state) && <><p>Payment verified. No funds have been released to the agent.</p>{latest.workflow_state === "scheduled" && <><button className="btn btn-primary" disabled={busy} onClick={() => void perform(async () => { const { data, error: invokeError } = await client.functions.invoke("inspection-qr", { body: { action: "issue", bookingId: latest.id } }); if (invokeError || !data?.token) throw new Error(data?.error ?? invokeError?.message ?? "QR unavailable"); setQrTokens((current) => ({ ...current, [latest.id]: data.token })); }, "Check-in code generated.")}>Generate check-in code</button>{qrTokens[latest.id] && <div className="inspection-mobile-token"><small>Show this one-time code to the assigned agent</small><QRCodeSVG value={qrTokens[latest.id]} size={220} level="H" includeMargin /> <code>{qrTokens[latest.id]}</code></div>}</>}{exactAddress && <p>Private inspection address: <strong>{exactAddress}</strong></p>}{exactCoordinates && <p>Private GPS pin: {exactCoordinates.latitude.toFixed(6)}, {exactCoordinates.longitude.toFixed(6)} · <a href={`https://www.google.com/maps/dir/?api=1&destination=${exactCoordinates.latitude},${exactCoordinates.longitude}`} target="_blank" rel="noreferrer">Open directions</a></p>}</>}
        {latest.gps_verified_at && !latest.tenant_confirmed_at && <button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => confirmInspectionAttendance(client, latest.id), "Your attendance was confirmed.")}>Confirm inspection took place</button>}
        {latest.workflow_state === "ready_for_release" && <p className="inspection-mobile-note">Both parties confirmed attendance. The booking is eligible for EscrowPay release; the listing manager can now submit the release request.</p>}
        {latest.payment_state === "paid" && !["disputed", "completed"].includes(latest.workflow_state) && <><input placeholder="Describe a no-show or problem" value={disputeReasons[latest.id] ?? ""} onChange={(e) => setDisputeReasons((v) => ({ ...v, [latest.id]: e.target.value }))} /><button className="btn btn-secondary" disabled={busy} onClick={() => void perform(() => reportInspectionDispute(client, latest.id, disputeReasons[latest.id] ?? ""), "Dispute recorded. Settlement blocked.")}>Report a problem</button></>}
      </article>}
      {!triggerOnly && isManager && <div className="inspection-mobile-manager"><h3>Inspection settings</h3><form onSubmit={saveFee}><label><input type="checkbox" checked={feeAvailable} onChange={(e) => setFeeAvailable(e.target.checked)} /> Inspection fee is available</label>{feeAvailable && <label>Inspection fee (₦)<input type="number" min="0" max="1000000" step="1" required value={feeInput} onChange={(e) => setFeeInput(e.target.value)} /></label>}<p>{feeAvailable ? "Tenant pays this fee plus TrueStay's ₦1,000 commission." : "Tenant pays only TrueStay's ₦1,000 commission."}</p><button className="btn btn-secondary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save fee settings"}</button></form><h3>Incoming requests</h3>{managerRows.map((row) => <article className="inspection-mobile-card" key={row.id}><strong>{row.workflow_state === "requested" && row.availability_end_at ? `Available ${when(row.scheduled_at)} – ${when(row.availability_end_at)}` : when(row.scheduled_at)}</strong><p>{row.workflow_state.replaceAll("_", " ")}</p>{row.workflow_state === "requested" && <><textarea value={managerMessages[row.id] ?? ""} maxLength={1000} placeholder="Optional appointment terms or instructions" onChange={(e) => setManagerMessages((v) => ({ ...v, [row.id]: e.target.value }))} /><div className="inspection-mobile-actions"><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void perform(() => decideTenantInspection(client,row.id,"accept",undefined,managerMessages[row.id]),"Request accepted.")}>Accept</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void perform(() => decideTenantInspection(client,row.id,"reject",undefined,managerMessages[row.id]),"Request rejected.")}>Reject</button></div><label>Alternative time<input type="datetime-local" min={minimumStart} max={maximumEnd} value={proposalTimes[row.id] ?? ""} onChange={(e) => setProposalTimes((v) => ({ ...v, [row.id]: e.target.value }))} /></label><button type="button" className="btn btn-secondary" disabled={busy || !proposalTimes[row.id]} onClick={() => void proposeTime(row)}>Propose new time</button></>}{row.payment_state === "paid" && !row.qr_scanned_at && <><input placeholder="Tenant QR token" value={scanTokens[row.id] ?? ""} onChange={(e) => setScanTokens((v) => ({ ...v, [row.id]: e.target.value }))} /><button type="button" className="btn btn-primary" disabled={busy || !scanTokens[row.id]} onClick={() => void perform(async () => { await scanInspectionQr(client,row.id,scanTokens[row.id]); await verifyGps(row.id); },"QR and GPS verified.")}>Verify code and GPS</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setScannerBookingId(row.id)}>Open camera scanner</button></>}{scannerBookingId === row.id && <InspectionQrScanner onClose={() => setScannerBookingId(null)} onScan={(token) => { setScannerBookingId(null); setScanTokens((v) => ({ ...v, [row.id]: token })); void perform(async () => { await scanInspectionQr(client,row.id,token); await verifyGps(row.id); },"QR and GPS verified."); }} />}{row.qr_scanned_at && !row.gps_verified_at && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void perform(() => verifyGps(row.id),"GPS proximity verified.")}>Retry GPS verification</button>}{row.gps_verified_at && !row.agent_confirmed_at && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void perform(() => confirmInspectionAttendance(client,row.id),"Agent attendance confirmed.")}>Confirm inspection took place</button>}{row.workflow_state === "ready_for_release" && row.settlement_state !== "paid" && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void perform(() => releaseInspectionEscrow(client,row.id),"Escrow release request submitted.")}>Release escrow</button>}</article>)}</div>}
    </>}
    {message && <p role="status" className="inspection-mobile-note">{message}</p>}{error && <div role="alert" className="inspection-mobile-error">
      <p>{error}</p>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => {
        setError("");
        void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Inspection details are still unavailable. Check your connection and try again."));
      }}>Reload inspection details</button>
    </div>}
  </section>;
}
