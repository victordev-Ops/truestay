import { createClient } from "npm:@supabase/supabase-js@2";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (Deno.env.get("INSPECTION_PAYMENTS_ENABLED") !== "true" || Deno.env.get("FLW_SETTLEMENT_APPROVED") !== "true") return json({ received: true, processing: false, reason: "payments_or_settlement_disabled" }, 200);
  const webhookSecret = Deno.env.get("FLW_WEBHOOK_SECRET_HASH");
  const secret = Deno.env.get("FLW_SECRET_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!webhookSecret || !secret || !url || !service) return json({ error: "Webhook configuration incomplete" }, 500);
  if (req.headers.get("verif-hash") !== webhookSecret) return json({ error: "Invalid webhook signature" }, 401);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  try {
    const payload = await req.json();
    const transactionId = String(payload?.data?.id ?? "");
    if (!transactionId) return json({ received: true, ignored: true });
    const verificationResponse = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, { headers: { Authorization: `Bearer ${secret}` } });
    const verification = await verificationResponse.json();
    const tx = verification?.data;
    if (!verificationResponse.ok || verification.status !== "success" || tx?.status !== "successful") return json({ error: "Transaction verification failed" }, 400);
    const reference = String(tx.tx_ref ?? "");
    const { data: intent, error: intentError } = await admin.from("inspection_payment_intents").select("*").eq("provider_reference", reference).single();
    if (intentError || !intent) return json({ error: "Unknown payment reference" }, 404);
    const verifiedMinor = Math.round(Number(tx.amount) * 100);
    if (tx.currency !== "NGN" || verifiedMinor !== Number(intent.amount_minor) || Number(tx.amount) < Number(intent.amount_minor) / 100) return json({ error: "Verified amount or currency does not match the booking" }, 409);

    const now = new Date().toISOString();
    const { data: booking, error: bookingError } = await admin.from("inspection_bookings").select("id,workflow_state,payment_state").eq("id", intent.booking_id).single();
    if (bookingError || !booking || !["accepted_awaiting_payment", "scheduled"].includes(booking.workflow_state) || !["pending", "unpaid", "paid"].includes(booking.payment_state)) return json({ error: "Booking is no longer payable; payment requires manual reconciliation" }, 409);
    const { error: updateIntentError } = await admin.from("inspection_payment_intents").update({ status: "successful", provider_transaction_id: transactionId, verified_at: now, provider_payload: { verified: true, currency: tx.currency, amount: tx.amount, transaction_id: transactionId } }).eq("id", intent.id).in("status", ["pending", "successful"]);
    if (updateIntentError) return json({ error: "Could not persist verified payment" }, 500);
    if (booking.payment_state !== "paid") {
      const { error: bookingUpdateError } = await admin.from("inspection_bookings").update({ payment_state: "paid", payment_verified_at: now, workflow_state: "scheduled", settlement_state: "disabled", updated_at: now }).eq("id", intent.booking_id);
      if (bookingUpdateError) return json({ error: "Payment verified but booking update failed; retry webhook" }, 500);
      const { error: eventError } = await admin.from("inspection_booking_events").insert({ booking_id: intent.booking_id, event_type: "payment_verified", event_data: { provider: "flutterwave", reference, transaction_id: transactionId, amount_minor: verifiedMinor, settlement: "disabled_pending_provider_approval" } });
      if (eventError) console.error("Payment verified but event logging failed", eventError);
    }
    return json({ received: true, verified: true });
  } catch (error) {
    console.error("Flutterwave webhook processing failed", error);
    return json({ error: "Webhook processing failed" }, 500);
  }
});
