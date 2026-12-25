import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  acceptProposedInspectionTime, confirmInspectionAttendance, decideTenantInspection,
  getPublicInspectionFee, listManagedInspectionRequests,
  listMyTenantInspections, reportInspectionDispute, requestTenantInspection,
  setPropertyInspectionFee, type InspectionBookingRow, type TrueStaySupabaseClient,
} from "@truestay/data-access";

const LIVE_PAYMENTS_ENABLED = import.meta.env.VITE_INSPECTION_PAYMENTS_ENABLED === "true" && import.meta.env.VITE_FLW_SETTLEMENT_APPROVED === "true";
const naira = (minor: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(minor / 100);
const when = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function InspectionWorkflowPanel({ client, propertyId, propertyTitle, triggerOnly = false }: { client: TrueStaySupabaseClient | null; propertyId: string; propertyTitle: string; triggerOnly?: boolean }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [fee, setFee] = useState<number | null>(null);
  const [feeInput, setFeeInput] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [notes, setNotes] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [tenantRows, setTenantRows] = useState<InspectionBookingRow[]>([]);
  const [exactAddress, setExactAddress] = useState("");
  const [exactCoordinates, setExactCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [managerRows, setManagerRows] = useState<InspectionBookingRow[]>([]);
  const [qrTokens, setQrTokens] = useState<Record<string, string>>({});
  const [scanTokens, setScanTokens] = useState<Record<string, string>>({});
  const [proposalTimes, setProposalTimes] = useState<Record<string, string>>({});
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
    const [nextFee, tenants, managers, canManage] = await Promise.all([
      getPublicInspectionFee(client, propertyId), listMyTenantInspections(client, id),
      listManagedInspectionRequests(client, id), client.rpc("can_manage_property", { _property_id: propertyId, _user_id: id }),
    ]);
    setFee(nextFee); setFeeInput(nextFee === null ? "" : String(nextFee / 100)); setIsManager(Boolean(canManage.data));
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
  const latest = tenantRows[0] ?? null;

  async function perform(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage(success); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Action failed. Please try again."); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); if (!client || !scheduledAt) return;
    await perform(() => requestTenantInspection(client, { propertyId, scheduledAt, notes }), "Your inspection request has been sent.");
    setNotes("");
    setModalOpen(false);
  }

  async function saveFee(event: FormEvent) {
    event.preventDefault(); if (!client) return;
    const amount = Number(feeInput);
    if (!Number.isFinite(amount) || amount < 0) { setError("Enter a valid fee in naira."); return; }
    await perform(() => setPropertyInspectionFee(client, propertyId, Math.round(amount * 100)), "Inspection fee saved.");
  }

  if (!client) return <section className={`inspection-mobile-panel${triggerOnly ? " inspection-trigger-only" : ""}`}><h2>Book an inspection</h2><p>Account services are not configured.</p></section>;
  return <section className={`inspection-mobile-panel${triggerOnly ? " inspection-trigger-only" : ""}`}>
    {!triggerOnly && <><span className="inspection-mobile-eyebrow">PROPERTY VISIT</span><h2>Book an inspection</h2><p>Request a visit for {propertyTitle}. The property manager must accept your preferred time before payment.</p></>}
    {!userId ? <><button type="button" className="btn btn-primary inspection-mobile-open" disabled>Book an Inspection</button><p>Sign in to request an inspection.</p></> : <>
      <button type="button" className="btn btn-primary inspection-mobile-open" onClick={() => setModalOpen(true)}>Book an Inspection</button>
      {modalOpen && <div className="inspection-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="inspection-modal-card" role="dialog" aria-modal="true" aria-labelledby="inspection-mobile-modal-title">
          <div className="inspection-modal-heading"><h3 id="inspection-mobile-modal-title">Book an Inspection</h3><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Close</button></div>
      <form onSubmit={submit} className="inspection-mobile-form"><label>Preferred date and time<input type="datetime-local" required value={scheduledAt} min={new Date(Date.now()+60000).toISOString().slice(0,16)} onChange={(e) => setScheduledAt(e.target.value)} /></label><label>Note (optional)<textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></label>
        <div className="inspection-mobile-fees"><span>Agent fee <strong>{fee === null ? "Not set" : naira(fee)}</strong></span><span>TrueStay platform fee <strong>₦1,000</strong></span><span>Total <strong>{fee === null ? "—" : naira(fee+100000)}</strong></span></div>
        <button className="btn btn-primary" type="submit" disabled={busy || fee === null}>Request inspection</button>
      </form>
        </section>
      </div>}
      {!triggerOnly && latest && <article className="inspection-mobile-card"><h3>Your request · {latest.workflow_state.replaceAll("_", " ")}</h3><p>{when(latest.scheduled_at)}</p>
        {latest.workflow_state === "proposed" && latest.proposed_scheduled_at && <><p>Proposed: {when(latest.proposed_scheduled_at)}</p><button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => acceptProposedInspectionTime(client, latest.id), "New time accepted.")}>Accept proposed time</button></>}
        {latest.workflow_state === "accepted_awaiting_payment" && <><p>{naira(latest.total_due_minor ?? 0)} total, including ₦1,000 TrueStay fee.</p>{LIVE_PAYMENTS_ENABLED ? <button className="btn btn-primary" disabled={busy} onClick={() => void perform(async () => { const result = await client.functions.invoke("inspection-payments", { body: { bookingId: latest.id } }); if (result.error || !result.data?.checkoutUrl) throw new Error(result.data?.error ?? result.error?.message ?? "Checkout unavailable"); window.location.assign(result.data.checkoutUrl); }, "Opening Flutterwave checkout…")}>Pay with Flutterwave</button> : <p className="inspection-mobile-note">Flutterwave payments are disabled until credentials and settlement approval are configured. Do not send money manually.</p>}</>}
        {latest.payment_state === "paid" && latest.workflow_state === "scheduled" && <><p>Payment verified. No funds have been released to the agent.</p>{exactAddress && <p>Private inspection address: <strong>{exactAddress}</strong></p>}{exactCoordinates && <p>Private GPS pin: {exactCoordinates.latitude.toFixed(6)}, {exactCoordinates.longitude.toFixed(6)} · <a href={`https://www.google.com/maps/dir/?api=1&destination=${exactCoordinates.latitude},${exactCoordinates.longitude}`} target="_blank" rel="noreferrer">Open directions</a></p>}<button className="btn btn-primary" disabled={busy} onClick={() => void perform(async () => { const { data, error: invokeError } = await client.functions.invoke("inspection-qr", { body: { action: "issue", bookingId: latest.id } }); if (invokeError || !data?.token) throw new Error(data?.error ?? invokeError?.message ?? "QR unavailable"); setQrTokens((current) => ({ ...current, [latest.id]: data.token })); }, "Check-in code generated.")}>Generate check-in code</button>{qrTokens[latest.id] && <div className="inspection-mobile-token"><small>Show this one-time code to the assigned agent</small><code>{qrTokens[latest.id]}</code></div>}</>}
        {latest.qr_scanned_at && !latest.tenant_confirmed_at && <button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => confirmInspectionAttendance(client, latest.id), "Your attendance was confirmed.")}>Confirm inspection took place</button>}
        {latest.workflow_state === "ready_for_release" && <p className="inspection-mobile-note">Both sides confirmed. Settlement remains disabled pending Flutterwave approval.</p>}
        {latest.payment_state === "paid" && !["disputed", "completed"].includes(latest.workflow_state) && <><input placeholder="Describe a no-show or problem" value={disputeReasons[latest.id] ?? ""} onChange={(e) => setDisputeReasons((v) => ({ ...v, [latest.id]: e.target.value }))} /><button className="btn btn-secondary" disabled={busy} onClick={() => void perform(() => reportInspectionDispute(client, latest.id, disputeReasons[latest.id] ?? ""), "Dispute recorded. Settlement blocked.")}>Report a problem</button></>}
      </article>}
      {!triggerOnly && isManager && <div className="inspection-mobile-manager"><h3>Inspection settings</h3><form onSubmit={saveFee}><label>Inspection fee (₦)<input type="number" min="0" step="1" required value={feeInput} onChange={(e) => setFeeInput(e.target.value)} /></label><button className="btn btn-secondary" disabled={busy}>Save fee</button></form><h3>Incoming requests</h3>{managerRows.map((row) => <article className="inspection-mobile-card" key={row.id}><strong>{when(row.scheduled_at)}</strong><p>{row.workflow_state.replaceAll("_", " ")}</p>{row.workflow_state === "requested" && <><div className="inspection-mobile-actions"><button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => decideTenantInspection(client,row.id,"accept"),"Request accepted.")}>Accept</button><button className="btn btn-secondary" disabled={busy} onClick={() => void perform(() => decideTenantInspection(client,row.id,"reject"),"Request rejected.")}>Reject</button></div><label>Alternative time<input type="datetime-local" value={proposalTimes[row.id] ?? ""} onChange={(e) => setProposalTimes((v) => ({ ...v, [row.id]: e.target.value }))} /></label><button className="btn btn-secondary" disabled={busy || !proposalTimes[row.id]} onClick={() => void perform(() => decideTenantInspection(client,row.id,"propose_time",new Date(proposalTimes[row.id]).toISOString()),"Alternative time sent.")}>Propose new time</button></>}{row.payment_state === "paid" && !row.qr_scanned_at && <><input placeholder="Tenant check-in code" value={scanTokens[row.id] ?? ""} onChange={(e) => setScanTokens((v) => ({ ...v, [row.id]: e.target.value }))} /><button className="btn btn-primary" disabled={busy || !scanTokens[row.id]} onClick={() => void perform(async () => { const { data, error: invokeError } = await client.functions.invoke("inspection-qr", { body: { action: "scan", bookingId: row.id, token: scanTokens[row.id] } }); if (invokeError || !data?.verified) throw new Error(data?.error ?? invokeError?.message ?? "QR verification failed"); },"Tenant check-in verified.")}>Verify check-in</button></>}{row.qr_scanned_at && !row.agent_confirmed_at && <button className="btn btn-primary" disabled={busy} onClick={() => void perform(() => confirmInspectionAttendance(client,row.id),"Agent attendance confirmed.")}>Confirm inspection took place</button>}</article>)}</div>}
    </>}
    {message && <p role="status" className="inspection-mobile-note">{message}</p>}{error && <p role="alert" className="inspection-mobile-error">{error}</p>}
  </section>;
}
