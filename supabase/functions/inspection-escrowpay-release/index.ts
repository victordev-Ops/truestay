import { createClient } from "npm:@supabase/supabase-js@2";
const API_BASE = "https://production-business-api.escrowpay.app/api/v1";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
async function release(transactionId: string, amountMinor: number, beneficiaryPartyId: string | null, idempotencyKey: string) {
  const key = Deno.env.get("ESCROWPAY_API_KEY");
  if (!key) throw new Error("EscrowPay API key is not configured.");
  const response = await fetch(`${API_BASE}/transactions/${encodeURIComponent(transactionId)}/releases`, {
    method: "POST",
    headers: { "X-API-Key": key, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ amount_minor: amountMinor, ...(beneficiaryPartyId ? { beneficiary_party_id: beneficiaryPartyId } : {}), reason: "TrueStay inspection verified by QR, GPS and both participants" }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error(result?.message ?? result?.error?.message ?? `EscrowPay release failed (${response.status}).`);
  return result.data ?? result;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  if (Deno.env.get("ESCROWPAY_INSPECTION_ENABLED") !== "true") return reply({ error: "EscrowPay settlement is not enabled." }, 503);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const platformPartyId = Deno.env.get("ESCROWPAY_PLATFORM_PARTY_ID");
  if (!url || !anon || !service || !platformPartyId) return reply({ error: "EscrowPay server configuration is incomplete." }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply({ error: "Authentication required" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
  try {
    const { bookingId } = await req.json() as { bookingId?: string };
    if (!bookingId) return reply({ error: "bookingId is required" }, 400);
    const { data: booking, error } = await admin.from("inspection_bookings").select("id,property_id,agent_user_id,tenant_user_id,workflow_state,payment_state,settlement_state,total_due_minor,agent_fee_minor,platform_fee_minor,escrowpay_transaction_id,qr_scanned_at,gps_verified_at,agent_confirmed_at,tenant_confirmed_at").eq("id", bookingId).single();
    if (error || !booking) return reply({ error: "Booking not found" }, 404);
    const { data: canManage } = await userClient.rpc("can_manage_property", { _property_id: booking.property_id, _user_id: auth.user.id });
    const { data: isAdmin } = await userClient.rpc("is_admin", { _user_id: auth.user.id });
    if (!canManage && !isAdmin && booking.agent_user_id !== auth.user.id) return reply({ error: "Only the listing manager or administrator can release this escrow." }, 403);
    if (booking.payment_state !== "paid" || booking.workflow_state !== "ready_for_release" || booking.settlement_state === "disputed" || !booking.qr_scanned_at || !booking.gps_verified_at || !booking.agent_confirmed_at || !booking.tenant_confirmed_at) return reply({ error: "Escrow is not eligible. QR, GPS, payment and both attendance confirmations are required." }, 409);
    if (!booking.escrowpay_transaction_id) return reply({ error: "No EscrowPay transaction is linked to this booking." }, 409);
    const managerFee = Number(booking.agent_fee_minor ?? 0);
    const platformFee = Number(booking.platform_fee_minor ?? 100000);
    if (managerFee + platformFee !== Number(booking.total_due_minor) || platformFee !== 100000) return reply({ error: "Booking fee snapshot is inconsistent. Contact support." }, 409);
    const { data: managerLink } = managerFee > 0 ? await admin.from("escrowpay_party_links").select("party_id,payout_account_id,party_status,payout_account_status").eq("user_id", booking.agent_user_id).maybeSingle() : { data: null };
    if (managerFee > 0 && (!managerLink?.party_id || managerLink.party_status !== "verified" || !managerLink.payout_account_id || managerLink.payout_account_status !== "verified")) return reply({ error: "The recipient's EscrowPay party or payout account is not verified." }, 409);
    const reference = `TS-INSP-${booking.id.replaceAll("-", "").slice(0, 24)}`;
    if (managerFee > 0) await release(booking.escrowpay_transaction_id, managerFee, managerLink!.party_id, `${reference}-agent-release`);
    await release(booking.escrowpay_transaction_id, platformFee, managerFee > 0 ? platformPartyId : null, `${reference}-platform-release`);
    await admin.from("inspection_bookings").update({ settlement_state: "processing", updated_at: new Date().toISOString() }).eq("id", booking.id);
    await admin.from("inspection_booking_events").insert({ booking_id: booking.id, actor_user_id: auth.user.id, event_type: "escrow_release_requested", event_data: { provider: "escrowpay", manager_fee_minor: managerFee, platform_fee_minor: platformFee } });
    return reply({ accepted: true, settlementState: "processing", message: "EscrowPay release requests were submitted. Final completion depends on EscrowPay payout webhooks." });
  } catch (error) {
    console.error("EscrowPay inspection release failed", error);
    return reply({ error: error instanceof Error ? error.message : "Escrow release could not be started." }, 502);
  }
});
