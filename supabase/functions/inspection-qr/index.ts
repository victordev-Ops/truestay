import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = { "Access-Control-Allow-Origin": Deno.env.get("INSPECTION_ALLOWED_ORIGIN") ?? "https://truestay-tau.vercel.app", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
async function sha256(value: string) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
function randomToken() { const bytes = crypto.getRandomValues(new Uint8Array(32)); return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(""); }
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "Server configuration incomplete" }, 500);
  const authorization = req.headers.get("Authorization"); if (!authorization) return reply({ error: "Authentication required" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth } = await userClient.auth.getUser(); if (!auth.user) return reply({ error: "Invalid session" }, 401);
  try {
    const body = await req.json() as { action?: string; bookingId?: string; token?: string };
    if (!body.bookingId) return reply({ error: "bookingId is required" }, 400);
    const { data: booking, error } = await admin.from("inspection_bookings").select("id,tenant_user_id,agent_user_id,payment_state,workflow_state,qr_token_hash,qr_expires_at,qr_scanned_at").eq("id", body.bookingId).single();
    if (error || !booking) return reply({ error: "Booking not found" }, 404);
    if (body.action === "issue") {
      if (booking.tenant_user_id !== auth.user.id) return reply({ error: "Only the tenant can request the inspection QR" }, 403);
      if (booking.payment_state !== "paid" || booking.workflow_state !== "scheduled") return reply({ error: "A verified payment is required before QR issuance" }, 409);
      if (booking.qr_scanned_at) return reply({ error: "This inspection QR has already been used" }, 409);
      const token = randomToken(), hash = await sha256(token), expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { error: updateError } = await admin.from("inspection_bookings").update({ qr_token_hash: hash, qr_expires_at: expiresAt, updated_at: new Date().toISOString() }).eq("id", booking.id);
      if (updateError) return reply({ error: "Could not issue QR" }, 500);
      await admin.from("inspection_booking_events").insert({ booking_id: booking.id, actor_user_id: auth.user.id, event_type: "qr_issued", event_data: { expires_at: expiresAt } });
      return reply({ token, expiresAt });
    }
    if (body.action === "scan") {
      if (booking.agent_user_id !== auth.user.id) return reply({ error: "Only the assigned agent can scan this QR" }, 403);
      if (!body.token || body.token.length !== 64 || !booking.qr_token_hash || await sha256(body.token) !== booking.qr_token_hash) return reply({ error: "Invalid QR token" }, 400);
      const { data: updated, error: scanError } = await admin.rpc("mark_inspection_qr_scanned", { _booking_id: booking.id, _agent_user_id: auth.user.id });
      if (scanError) return reply({ error: scanError.message }, 409);
      return reply({ verified: true, booking: updated });
    }
    return reply({ error: "Unsupported action" }, 400);
  } catch (error) { console.error("inspection QR failed", error); return reply({ error: "QR operation failed" }, 500); }
});
