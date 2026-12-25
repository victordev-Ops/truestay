import { createClient } from "npm:@supabase/supabase-js@2";

const API_BASE = "https://production-business-api.escrowpay.app/api/v1";
function equalConstantTime(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function verifySignature(raw: Uint8Array, header: string | null, secret: string): Promise<boolean> {
  if (!header) return false;
  const fields = Object.fromEntries(header.split(",").map((part) => part.trim().split("=")));
  const timestamp = fields.t, signature = fields.v1;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;
  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const message = new Uint8Array(prefix.length + raw.length);
  message.set(prefix); message.set(raw, prefix.length);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const hex = [...digest].map((value) => value.toString(16).padStart(2, "0")).join("");
  return equalConstantTime(new TextEncoder().encode(hex), new TextEncoder().encode(signature.toLowerCase()));
}
async function providerGet(path: string) {
  const key = Deno.env.get("ESCROWPAY_API_KEY");
  if (!key) throw new Error("EscrowPay API key is not configured.");
  const response = await fetch(`${API_BASE}${path}`, { headers: { "X-API-Key": key } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error("EscrowPay transaction verification failed.");
  return result.data ?? result;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const url = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), secret = Deno.env.get("ESCROWPAY_WEBHOOK_SECRET");
  const previousSecret = Deno.env.get("ESCROWPAY_WEBHOOK_SECRET_PREVIOUS");
  if (!url || !service || !secret) return new Response("Webhook is not configured", { status: 500 });
  const raw = new Uint8Array(await req.arrayBuffer());
  const signature = req.headers.get("EscrowPay-Signature");
  const validSignature = await verifySignature(raw, signature, secret) || Boolean(previousSecret && await verifySignature(raw, signature, previousSecret));
  if (!validSignature) return new Response("Invalid signature", { status: 401 });

  const event = JSON.parse(new TextDecoder().decode(raw)) as { id?: string; type?: string; object_id?: string; data?: Record<string, unknown> };
  const headerEventId = req.headers.get("EscrowPay-Event-Id");
  if (headerEventId && event.id && headerEventId !== event.id) return new Response("Event ID mismatch", { status: 400 });
  const eventId = event.id ?? headerEventId;
  if (!eventId || !event.type) return new Response("Invalid event", { status: 400 });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { error: insertError } = await admin.from("escrowpay_webhook_events").insert({ event_id: eventId, event_type: event.type, object_id: event.object_id ?? null, payload: event });
  if (insertError?.code === "23505") {
    const { data: prior } = await admin.from("escrowpay_webhook_events").select("processed_at").eq("event_id", eventId).maybeSingle();
    if (prior?.processed_at) return new Response("Already processed", { status: 200 });
  } else if (insertError) return new Response("Could not record webhook", { status: 500 });

  try {
    const transactionId = String(event.data?.transaction_id ?? event.object_id ?? "");
    const { data: intent, error: intentError } = await admin.from("inspection_payment_intents")
      .select("id,booking_id,amount_minor,provider_transaction_id")
      .eq("provider", "escrowpay").eq("provider_transaction_id", transactionId).maybeSingle();
    if (intentError) throw intentError;
    if (!intent) {
      if (transactionId) {
        const providerTransaction = await providerGet(`/transactions/${encodeURIComponent(transactionId)}`);
        const externalReference = String(providerTransaction.external_reference ?? "");
        if (externalReference.startsWith("TS-INSP-")) {
          await admin.from("escrowpay_webhook_events").update({ processing_error: "TrueStay transaction arrived before its payment-intent row; retry this event." }).eq("event_id", eventId);
          return new Response("Inspection payment intent not ready; retry", { status: 500 });
        }
      }
      await admin.from("escrowpay_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: "Ignored event not associated with a TrueStay inspection." }).eq("event_id", eventId);
      return new Response("Ignored non-inspection event", { status: 200 });
    }

    const { data: booking, error: bookingError } = await admin.from("inspection_bookings")
      .select("id,total_due_minor,agent_fee_minor,tenant_user_id,settlement_state")
      .eq("id", intent.booking_id).single();
    if (bookingError || !booking) throw new Error("Inspection booking not found.");

    if (event.type === "transaction.funded") {
      const live = await providerGet(`/transactions/${encodeURIComponent(transactionId)}`);
      const amount = Number(live.amount_minor ?? live.amountMinor ?? intent.amount_minor);
      const status = String(live.status ?? "").toLowerCase();
      if (status !== "funded" || amount !== Number(booking.total_due_minor) || String(live.currency ?? "NGN") !== "NGN") throw new Error("EscrowPay transaction does not match the booking amount or funded status.");
      await admin.from("inspection_payment_intents").update({ status: "successful", verified_at: new Date().toISOString(), provider_payload: { event_id: eventId, transaction_status: status, amount_minor: amount } }).eq("id", intent.id);
      await admin.from("inspection_bookings").update({ payment_state: "paid", payment_verified_at: new Date().toISOString(), escrowpay_funded_minor: Number(live.funded_minor ?? amount), workflow_state: "scheduled", settlement_state: "pending_provider_approval", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_verified", event_data: { provider: "escrowpay", transaction_id: transactionId, amount_minor: amount } });
    } else if (event.type === "transaction.partially_funded") {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_partially_funded", event_data: { provider: "escrowpay", transaction_id: transactionId, remaining_minor: event.data?.remaining_minor ?? null } });
    } else if (event.type === "transaction.overpaid") {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_overpaid", event_data: { provider: "escrowpay", event_id: eventId, excess_minor: event.data?.excess_minor ?? null, disposition: event.data?.disposition ?? null } });
    } else if (event.type === "charge.reversed") {
      await admin.from("inspection_payment_intents").update({ status: "failed", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
      await admin.from("inspection_bookings").update({ payment_state: "failed", settlement_state: "disputed", workflow_state: "disputed", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_reversed", event_data: { provider: "escrowpay", event_id: eventId } });
    } else if (event.type === "transaction.expired" || event.type === "transaction.cancelled" || event.type === "charge.failed") {
      await admin.from("inspection_payment_intents").update({ status: "failed", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
      await admin.from("inspection_bookings").update({ payment_state: "failed", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "payment_failed", event_data: { provider: "escrowpay", event: event.type } });
    } else if (event.type === "release.completed") {
      await admin.from("inspection_bookings").update({ settlement_state: "processing", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_release_completed", event_data: { provider: "escrowpay", event_id: eventId, beneficiary_party_id: event.data?.beneficiary_party_id ?? null } });
    } else if (event.type === "payout.completed") {
      const partyId = String(event.data?.beneficiary_party_id ?? "");
      const { data: links } = await admin.from("escrowpay_party_links").select("user_id,party_id").in("party_id", [partyId]);
      const agentPayout = links?.some((link) => link.user_id !== booking.tenant_user_id) ?? false;
      const update = agentPayout ? { escrowpay_agent_payout_completed_at: new Date().toISOString() } : { escrowpay_platform_payout_completed_at: new Date().toISOString() };
      await admin.from("inspection_bookings").update(update).eq("id", booking.id);
      const { data: current } = await admin.from("inspection_bookings").select("agent_fee_minor,escrowpay_agent_payout_completed_at,escrowpay_platform_payout_completed_at").eq("id", booking.id).single();
      const agentDone = Number(current?.agent_fee_minor ?? 0) === 0 || Boolean(current?.escrowpay_agent_payout_completed_at) || agentPayout;
      const platformDone = Boolean(current?.escrowpay_platform_payout_completed_at) || !agentPayout;
      if (agentDone && platformDone) await admin.from("inspection_bookings").update({ settlement_state: "paid", workflow_state: "completed", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_payout_completed", event_data: { provider: "escrowpay", event_id: eventId, beneficiary_party_id: partyId } });
    } else if (["payout.failed", "release.failed", "refund.failed", "refund.requires_action"].includes(event.type)) {
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "escrow_operation_requires_review", event_data: { provider: "escrowpay", event_id: eventId, event: event.type } });
    } else if (event.type === "refund.completed") {
      await admin.from("inspection_payment_intents").update({ status: "refunded", provider_payload: { event_id: eventId, type: event.type } }).eq("id", intent.id);
      await admin.from("inspection_bookings").update({ payment_state: "refunded", settlement_state: "refunded", workflow_state: "cancelled", updated_at: new Date().toISOString() }).eq("id", booking.id);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, event_type: "refund_completed", event_data: { provider: "escrowpay", event_id: eventId } });
    }
    await admin.from("escrowpay_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("event_id", eventId);
    return new Response("ok", { status: 200 });
  } catch (error) {
    console.error("EscrowPay webhook processing failed", error);
    await admin.from("escrowpay_webhook_events").update({ processing_error: error instanceof Error ? error.message : "Processing failed" }).eq("event_id", eventId);
    return new Response("Processing failed", { status: 500 });
  }
});
