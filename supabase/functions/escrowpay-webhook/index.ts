import { createClient } from "npm:@supabase/supabase-js@2";

const API_BASE = "https://production-business-api.escrowpay.app/api/v1";
function equalConstantTime(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function verifySignature(raw: Uint8Array, header: string | null, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  const fields = Object.fromEntries(header.split(",").map((part) => {
    const idx = part.indexOf("="); return idx < 0 ? [part.trim(), ""] : [part.slice(0, idx).trim(), part.slice(idx + 1).trim()];
  }));
  const timestamp = fields.t, signature = fields.v1;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const now = Math.floor(Date.now() / 1000);
  const ts = Number(timestamp);
  if (Math.abs(now - ts) > 300) return false;
  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const message = new Uint8Array(prefix.length + raw.length);
  message.set(prefix); message.set(raw, prefix.length);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const expected = [...digest].map((value) => value.toString(16).padStart(2, "0")).join("");
  return equalConstantTime(new TextEncoder().encode(expected), new TextEncoder().encode(signature.toLowerCase()));
}
async function providerGet(path: string) {
  const key = Deno.env.get("ESCROWPAY_API_KEY");
  if (!key) throw new Error("EscrowPay API key is not configured.");
  const response = await fetch(`${API_BASE}${path}`, { headers: { "X-API-Key": key } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error("EscrowPay transaction verification failed.");
  return result.data ?? result;
}

const parseEvent = (raw: Uint8Array) => {
  try { return JSON.parse(new TextDecoder().decode(raw)) as { id?: string; type?: string; object_id?: string; data?: Record<string, unknown> }; }
  catch { return null; }
};
const asMinor = (value: unknown) => {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const url = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), secret = Deno.env.get("ESCROWPAY_WEBHOOK_SECRET");
  const previousSecret = Deno.env.get("ESCROWPAY_WEBHOOK_SECRET_PREVIOUS");
  if (!url || !service || !secret) return new Response("Webhook is not configured", { status: 500 });
  const raw = new Uint8Array(await req.arrayBuffer());
  const signature = req.headers.get("EscrowPay-Signature");
  const validSignature = await verifySignature(raw, signature, secret) || Boolean(previousSecret && await verifySignature(raw, signature, previousSecret));
  if (!validSignature) return new Response("Invalid signature", { status: 401 });

  const event = parseEvent(raw);
  if (!event) return new Response("Invalid JSON payload", { status: 400 });
  const headerEventId = req.headers.get("EscrowPay-Event-Id");
  if (headerEventId && event.id && headerEventId !== event.id) return new Response("Event ID mismatch", { status: 400 });
  const eventId = event.id ?? headerEventId;
  if (!eventId || !event.type) return new Response("Invalid event", { status: 400 });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { error: insertError } = await admin.from("escrowpay_webhook_events").insert({ event_id: eventId, event_type: event.type, object_id: event.object_id ?? null, payload: event });
  if (insertError?.code === "23505") {
    const { data: prior, error: priorError } = await admin.from("escrowpay_webhook_events").select("processed_at,processing_error").eq("event_id", eventId).maybeSingle();
    if (priorError) return new Response("Could not read webhook state", { status: 500 });
    if (prior?.processed_at) return new Response("Already processed", { status: 200 });
    // Duplicate delivery while previous attempt failed/in-flight: continue and let processing be idempotent.
  } else if (insertError) return new Response("Could not record webhook", { status: 500 });

  try {
    const transactionId = String(event.data?.transaction_id ?? event.object_id ?? "");
    const { data: intent, error: intentError } = await admin.from("inspection_payment_intents")
      .select("id,booking_id,amount_minor,provider_transaction_id,status")
      .eq("provider", "escrowpay").eq("provider_transaction_id", transactionId).maybeSingle();
    if (intentError) throw intentError;
    if (!intent) {
      if (transactionId) {
        const providerTransaction = await providerGet(`/transactions/${encodeURIComponent(transactionId)}`);
        const externalReference = String(providerTransaction.external_reference ?? providerTransaction.externalReference ?? "");
        if (externalReference.startsWith("TS-INSP-")) {
          await admin.from("escrowpay_webhook_events").update({ processing_error: "TrueStay transaction arrived before its payment-intent row; retry this event." }).eq("event_id", eventId);
          return new Response("Inspection payment intent not ready; retry", { status: 500 });
        }
      }
      await admin.from("escrowpay_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: "Ignored event not associated with a TrueStay inspection." }).eq("event_id", eventId);
      return new Response("Ignored non-inspection event", { status: 200 });
    }

    const { data: booking, error: bookingError } = await admin.from("inspection_bookings")
      .select("id,total_due_minor,agent_fee_minor,tenant_user_id,settlement_state,payment_state,workflow_state,agent_user_id,escrowpay_transaction_id,escrowpay_agent_payout_completed_at,escrowpay_platform_payout_completed_at")
      .eq("id", intent.booking_id).single();
    if (bookingError || !booking) throw new Error("Inspection booking not found.");
    // Late events from a superseded (expired or cancelled) attempt must not touch the current one.
    if (booking.escrowpay_transaction_id && booking.escrowpay_transaction_id !== transactionId && ["transaction.expired", "transaction.cancelled", "charge.failed"].includes(event.type)) {
      await admin.from("escrowpay_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: "Superseded payment attempt." }).eq("event_id", eventId);
      return new Response("ok", { status: 200 });
    }
    if (booking.escrowpay_transaction_id && booking.escrowpay_transaction_id !== transactionId) throw new Error("Transaction ID does not match booking.");

    if (event.type === "transaction.funded" && ["paid", "refunded"].includes(booking.payment_state)) {
      // A replayed funding event must not move an inspection backwards.
    } else if (event.type === "transaction.funded") {
      const live = await providerGet(`/transactions/${encodeURIComponent(transactionId)}`);
      const amount = asMinor(live.amount_minor ?? live.amountMinor ?? intent.amount_minor);
      const funded = asMinor(live.funded_minor ?? live.fundedMinor ?? amount);
      const status = String(live.status ?? "").toLowerCase();
      const currency = String(live.currency ?? "NGN").toUpperCase();
      const liveId = String(live.id ?? live.transaction_id ?? transactionId);
      if (liveId !== transactionId || status !== "funded" || amount !== Number(booking.total_due_minor) || funded !== amount || currency !== "NGN") {
        throw new Error("EscrowPay transaction does not match the booking amount, currency or funded status.");
      }
      const { error: intentUpdateError } = await admin.from("inspection_payment_intents").update({ status: "successful", verified_at: new Date().toISOString(), provider_payload: { event_id: eventId, transaction_status: status, amount_minor: amount, funded_minor: funded } }).eq("id", intent.id);
      if (intentUpdateError) throw intentUpdateError;
      const { error: bookingUpdateError } = await admin.from("inspection_bookings").update({ payment_state: "paid", payment_verified_at: new Date().toISOString(), escrowpay_funded_minor: funded, escrowpay_transaction_id: transactionId, workflow_state: "scheduled", settlement_state: booking.settlement_state === "paid" ? "paid" : "pending_provider_approval", updated_at: new Date().toISOString() }).eq("id", booking.id);
      if (bookingUpdateError) throw bookingUpdateError;
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_verified", event_data: { provider: "escrowpay", transaction_id: transactionId, amount_minor: amount } });
    } else if (event.type === "transaction.partially_funded") {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_partially_funded", event_data: { provider: "escrowpay", transaction_id: transactionId, remaining_minor: asMinor(event.data?.remaining_minor) } });
    } else if (event.type === "transaction.overpaid") {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_overpaid", event_data: { provider: "escrowpay", event_id: eventId, excess_minor: asMinor(event.data?.excess_minor), disposition: event.data?.disposition ?? null } });
    } else if (event.type === "charge.reversed") {
      await admin.from("inspection_payment_intents").update({ status: "failed", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
      await admin.from("inspection_bookings").update({ payment_state: "failed", settlement_state: "disputed", workflow_state: "disputed", updated_at: new Date().toISOString() }).eq("id", booking.id).neq("settlement_state", "paid");
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_reversed", event_data: { provider: "escrowpay", event_id: eventId } });
    } else if (event.type === "transaction.expired" || event.type === "transaction.cancelled" || event.type === "charge.failed") {
      // Do not overwrite a verified paid booking.
      if (booking.payment_state !== "paid") {
        await admin.from("inspection_payment_intents").update({ status: "failed", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
        await admin.from("inspection_bookings").update({ payment_state: "failed", updated_at: new Date().toISOString() }).eq("id", booking.id).eq("payment_state", "pending");
      }
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_failed", event_data: { provider: "escrowpay", event: event.type, ignored_because_paid: booking.payment_state === "paid" } });
    } else if (event.type === "release.completed") {
      const partyId = String(event.data?.beneficiary_party_id ?? event.data?.beneficiaryPartyId ?? "");
      const { error: updateError } = await admin.from("inspection_bookings").update({ settlement_state: "processing", updated_at: new Date().toISOString() }).eq("id", booking.id).neq("settlement_state", "paid");
      if (updateError) throw updateError;
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_release_completed", event_data: { provider: "escrowpay", event_id: eventId, beneficiary_party_id: partyId || null } });
    } else if (event.type === "payout.completed") {
      const partyId = String(event.data?.beneficiary_party_id ?? event.data?.beneficiaryPartyId ?? "");
      const payoutResourceId = String(event.data?.payout_id ?? event.data?.payoutId ?? event.data?.id ?? event.object_id ?? "");
      if (!partyId) throw new Error("Payout event missing beneficiary party ID.");
      const payout = payoutResourceId ? await providerGet(`/payouts/${encodeURIComponent(payoutResourceId)}`) : null;
      const payoutTx = String(payout?.transaction_id ?? payout?.transactionId ?? transactionId);
      const payoutParty = String(payout?.beneficiary_party_id ?? payout?.beneficiaryPartyId ?? partyId);
      const payoutAmount = asMinor(payout?.amount_minor ?? payout?.amountMinor);
      const payoutStatus = String(payout?.status ?? "completed").toLowerCase();
      if (payoutTx !== transactionId || payoutParty !== partyId || payoutStatus !== "completed") {
        throw new Error("Payout event does not match the provider payout record.");
      }
      const { data: managerLink } = await admin.from("escrowpay_party_links").select("user_id,party_id,payout_account_id").eq("party_id", partyId).maybeSingle();
      const platformPartyId = Deno.env.get("ESCROWPAY_PLATFORM_PARTY_ID") ?? "";
      const isPlatform = partyId === platformPartyId;
      const isManager = Boolean(managerLink?.user_id && managerLink.user_id === booking.agent_user_id);
      if (!isPlatform && !isManager) throw new Error("Payout beneficiary does not match the booking manager or TrueStay platform.");
      if (payoutAmount !== null) {
        const expected = isManager ? Number(booking.agent_fee_minor ?? 0) : 100000;
        if (payoutAmount !== expected) throw new Error("Payout amount does not match the expected beneficiary amount.");
      }
      const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (isManager) update.escrowpay_agent_payout_completed_at = new Date().toISOString();
      if (isPlatform) update.escrowpay_platform_payout_completed_at = new Date().toISOString();
      const { error: payoutUpdateError } = await admin.from("inspection_bookings").update(update).eq("id", booking.id);
      if (payoutUpdateError) throw payoutUpdateError;
      const { data: current, error: currentError } = await admin.from("inspection_bookings").select("agent_fee_minor,escrowpay_agent_payout_completed_at,escrowpay_platform_payout_completed_at,settlement_state").eq("id", booking.id).single();
      if (currentError || !current) throw currentError ?? new Error("Could not reload booking after payout.");
      const agentDone = Number(current.agent_fee_minor ?? 0) === 0 || Boolean(current.escrowpay_agent_payout_completed_at);
      const platformDone = Boolean(current.escrowpay_platform_payout_completed_at);
      if (agentDone && platformDone) {
        const { error: doneError } = await admin.from("inspection_bookings").update({ settlement_state: "paid", workflow_state: "completed", updated_at: new Date().toISOString() }).eq("id", booking.id);
        if (doneError) throw doneError;
      } else {
        const { error: processingError } = await admin.from("inspection_bookings").update({ settlement_state: "processing", updated_at: new Date().toISOString() }).eq("id", booking.id).neq("settlement_state", "paid");
        if (processingError) throw processingError;
      }
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_payout_completed", event_data: { provider: "escrowpay", event_id: eventId, beneficiary_party_id: partyId, payout_id: payoutResourceId || null, role: isManager ? "manager" : "platform" } });
    } else if (event.type === "payout.failed") {
      const partyId = String(event.data?.beneficiary_party_id ?? event.data?.beneficiaryPartyId ?? "");
      await admin.from("inspection_bookings").update({ settlement_state: "disputed", updated_at: new Date().toISOString() }).eq("id", booking.id).neq("settlement_state", "paid");
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_payout_failed", event_data: { provider: "escrowpay", event_id: eventId, beneficiary_party_id: partyId || null, transaction_id: transactionId } });
    } else if (["release.failed", "refund.failed", "refund.requires_action"].includes(event.type)) {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_operation_requires_review", event_data: { provider: "escrowpay", event_id: eventId, event: event.type, transaction_id: transactionId } });
    } else if (event.type === "refund.completed") {
      const refundAmount = asMinor(event.data?.amount_minor ?? event.data?.amountMinor);
      if (refundAmount !== null && refundAmount !== Number(booking.total_due_minor)) {
        // Record but do not mark fully refunded unless amount matches.
        await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "refund_completed_amount_mismatch", event_data: { provider: "escrowpay", event_id: eventId, amount_minor: refundAmount } });
      } else {
        await admin.from("inspection_payment_intents").update({ status: "refunded", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
        await admin.from("inspection_bookings").update({ payment_state: "refunded", settlement_state: "refunded", workflow_state: "cancelled", updated_at: new Date().toISOString() }).eq("id", booking.id).neq("settlement_state", "paid");
        await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "refund_completed", event_data: { provider: "escrowpay", event_id: eventId, amount_minor: refundAmount } });
      }
    } else {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "provider_event_ignored", event_data: { provider: "escrowpay", event_id: eventId, event: event.type } });
    }
    await admin.from("escrowpay_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("event_id", eventId);
    return new Response("ok", { status: 200 });
  } catch (error) {
    console.error("EscrowPay webhook processing failed", error);
    await admin.from("escrowpay_webhook_events").update({ processing_error: error instanceof Error ? error.message : "Processing failed" }).eq("event_id", eventId);
    return new Response("Processing failed", { status: 500 });
  }
});
