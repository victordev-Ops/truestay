import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: "Server configuration is incomplete" }, 500);

  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "Authentication required" }, 401);
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "Invalid session" }, 401);

  try {
    const body = await req.json() as { action?: string; bookingId?: string; token?: string };
    if (body.action !== "scan" || !body.bookingId || !body.token) {
      return json({ error: "Expected action=scan, bookingId and token" }, 400);
    }
    if (body.token.length < 32 || body.token.length > 256) return json({ error: "Invalid QR token" }, 400);

    const tokenHash = await sha256(body.token);
    const { data: booking, error: lookupError } = await admin
      .from("inspection_bookings")
      .select("id,agent_user_id,payment_state,workflow_state,qr_token_hash,qr_expires_at,qr_scanned_at")
      .eq("id", body.bookingId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!booking || booking.agent_user_id !== authData.user.id) return json({ error: "Booking not found or not assigned to you" }, 404);
    if (booking.payment_state !== "paid_held" || !["scheduled", "awaiting_inspection"].includes(booking.workflow_state)) {
      return json({ error: "Booking is not eligible for verification" }, 409);
    }
    if (booking.qr_token_hash !== tokenHash) return json({ error: "QR code is invalid" }, 403);
    if (!booking.qr_expires_at || new Date(booking.qr_expires_at).getTime() <= Date.now()) return json({ error: "QR code has expired" }, 410);
    if (booking.qr_scanned_at) return json({ error: "QR code has already been used" }, 409);

    const { error: scanError } = await admin.rpc("mark_inspection_qr_scanned", {
      _booking_id: body.bookingId,
      _agent_user_id: authData.user.id,
    });
    if (scanError) throw scanError;
    return json({ ok: true, message: "Tenant QR verified. Both parties must now confirm the inspection.", bookingId: body.bookingId });
  } catch (error) {
    console.error("inspection-qr error", error);
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 400);
  }
});
