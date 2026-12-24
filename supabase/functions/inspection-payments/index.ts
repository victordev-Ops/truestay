import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("INSPECTION_ALLOWED_ORIGIN") ?? "https://truestay-tau.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const enabled = () => Deno.env.get("INSPECTION_PAYMENTS_ENABLED") === "true" && Deno.env.get("FLW_SETTLEMENT_APPROVED") === "true";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  if (!enabled()) return reply({ error: "Inspection payments are not enabled. Provider credentials and settlement approval are still pending." }, 503);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("FLW_SECRET_KEY");
  const appUrl = Deno.env.get("APP_BASE_URL");
  if (!url || !anon || !service || !secret || !appUrl) return reply({ error: "Payment service configuration is incomplete" }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply({ error: "Authentication required" }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);

  try {
    const { bookingId } = await req.json() as { bookingId?: string };
    if (!bookingId) return reply({ error: "bookingId is required" }, 400);
    const { data: booking, error: bookingError } = await admin.from("inspection_bookings").select("id,tenant_user_id,workflow_state,payment_state,total_due_minor,currency,property_label").eq("id", bookingId).single();
    if (bookingError || !booking) return reply({ error: "Booking not found" }, 404);
    if (booking.tenant_user_id !== auth.user.id) return reply({ error: "Only the requesting tenant can pay" }, 403);
    if (booking.workflow_state !== "accepted_awaiting_payment" || booking.payment_state !== "unpaid") return reply({ error: "This booking is not awaiting payment" }, 409);
    if (!booking.total_due_minor || booking.total_due_minor <= 0) return reply({ error: "Invalid booking amount" }, 400);
    const { data: existing } = await admin.from("inspection_payment_intents").select("id,status,checkout_url,provider_reference").eq("booking_id", bookingId).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing?.checkout_url) return reply({ checkoutUrl: existing.checkout_url, reference: existing.provider_reference });

    const reference = `TS-INSP-${bookingId.replaceAll("-", "").slice(0, 18)}-${crypto.randomUUID().slice(0, 8)}`;
    const amount = Number(booking.total_due_minor) / 100;
    const response = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        tx_ref: reference,
        amount,
        currency: "NGN",
        redirect_url: `${appUrl.replace(/\/$/, "")}/inspection/payment-return`,
        customer: { email: auth.user.email, name: auth.user.user_metadata?.full_name ?? auth.user.email },
        meta: { booking_id: bookingId, tenant_user_id: auth.user.id, purpose: "inspection" },
        customizations: { title: "TrueStay inspection", description: `Inspection for ${booking.property_label ?? "property"}`, logo: `${appUrl.replace(/\/$/, "")}/favicon.ico` },
      }),
    });
    const result = await response.json();
    if (!response.ok || result.status !== "success" || !result.data?.link) return reply({ error: "Flutterwave could not initialize this payment" }, 502);

    const { error: insertError } = await admin.from("inspection_payment_intents").insert({
      booking_id: bookingId, tenant_user_id: auth.user.id, provider_reference: reference,
      amount_minor: booking.total_due_minor, currency: "NGN", checkout_url: result.data.link,
      provider_payload: { initialized: true },
    });
    if (insertError) return reply({ error: "Could not record payment attempt" }, 500);
    await admin.from("inspection_bookings").update({ payment_state: "pending", payment_reference: reference, updated_at: new Date().toISOString() }).eq("id", bookingId);
    await admin.from("inspection_booking_events").insert({ booking_id: bookingId, actor_user_id: auth.user.id, event_type: "payment_pending", event_data: { provider: "flutterwave", reference } });
    return reply({ checkoutUrl: result.data.link, reference });
  } catch (error) {
    console.error("inspection payment initialization failed", error);
    return reply({ error: "Unable to initialize payment" }, 500);
  }
});
