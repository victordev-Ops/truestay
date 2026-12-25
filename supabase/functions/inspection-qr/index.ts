import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
async function sha256(value: string) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
function randomToken() { const bytes = crypto.getRandomValues(new Uint8Array(32)); return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(""); }
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isToken = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "Server configuration incomplete" }, 500);
  const authorization = req.headers.get("Authorization"); if (!authorization) return reply({ error: "Authentication required" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser(); if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
  try {
    const body = await req.json().catch(() => ({})) as { action?: string; bookingId?: string; token?: string };
    const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
    if (!isUuid(bookingId)) return reply({ error: "A valid bookingId is required" }, 400);
    const { data: booking, error } = await admin.from("inspection_bookings").select("id,tenant_user_id,agent_user_id,payment_state,workflow_state,qr_token_hash,qr_expires_at,qr_scanned_at").eq("id", bookingId).single();
    if (error || !booking) return reply({ error: "Booking not found" }, 404);
    if (body.action === "issue") {
      if (booking.tenant_user_id !== auth.user.id) return reply({ error: "Only the tenant can request the inspection QR" }, 403);
      if (booking.payment_state !== "paid" || booking.workflow_state !== "scheduled") return reply({ error: "A verified payment is required before QR issuance" }, 409);
      if (booking.qr_scanned_at) return reply({ error: "This inspection QR has already been used" }, 409);
      const token = randomToken(), hash = await sha256(token), expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { error: updateError } = await admin.from("inspection_bookings").update({ qr_token_hash: hash, qr_expires_at: expiresAt, updated_at: new Date().toISOString() }).eq("id", booking.id).eq("tenant_user_id", auth.user.id).eq("payment_state", "paid").eq("workflow_state", "scheduled").is("qr_scanned_at", null);
      if (updateError) { console.error("issue QR update failed", updateError); return reply({ error: "Could not issue QR" }, 500); }
      const { error: eventError } = await admin.from("inspection_booking_events").insert({ booking_id: booking.id, actor_user_id: auth.user.id, event_type: "qr_issued", event_data: { expires_at: expiresAt } });
      if (eventError) console.error("qr_issued event insert failed", eventError);
      return reply({ token, expiresAt });
    }
    if (body.action === "scan") {
      if (booking.agent_user_id !== auth.user.id) return reply({ error: "Only the assigned agent can scan this QR" }, 403);
      if (!isToken(body.token) || !booking.qr_token_hash) return reply({ error: "Invalid QR token" }, 400);
      const presentedHash = await sha256(body.token);
      if (presentedHash !== booking.qr_token_hash) return reply({ error: "Invalid QR token" }, 400);
      if (booking.qr_scanned_at) return reply({ error: "This inspection QR has already been used" }, 409);
      if (!booking.qr_expires_at || new Date(booking.qr_expires_at).getTime() <= Date.now()) return reply({ error: "This QR code has expired. Ask the tenant to generate a new one." }, 409);
      const { data: updated, error: scanError } = await admin.rpc("mark_inspection_qr_scanned", { _booking_id: booking.id, _agent_user_id: auth.user.id });
      if (scanError) return reply({ error: "This QR code could not be verified. It may be expired or already used." }, 409);
      return reply({ verified: true, booking: updated });
    }
    return reply({ error: "Unsupported action" }, 400);
  } catch (error) { console.error("inspection QR failed", error); return reply({ error: "QR operation failed" }, 500); }
});
