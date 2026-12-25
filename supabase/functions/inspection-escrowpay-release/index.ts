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
  const body: Record<string, unknown> = { amount_minor: amountMinor, reason: "TrueStay inspection verified by QR, GPS and both participants" };
  if (beneficiaryPartyId) body.beneficiary_party_id = beneficiaryPartyId;
  const response = await fetch(`${API_BASE}/transactions/${encodeURIComponent(transactionId)}/releases`, {
    method: "POST",
    headers: { "X-API-Key": key, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) {
    const code = String(result?.error?.code ?? result?.code ?? "");
    const message = String(result?.message ?? result?.error?.message ?? "");
    // Idempotent replay: treat an already-completed/duplicate release as accepted.
    if (response.status === 409 || /already|duplicate|idempot/i.test(code + " " + message)) return { replayed: true, data: result.data ?? result };
    console.error("EscrowPay release API error", { status: response.status, code });
    throw new Error("Escrow release could not be completed. Please try again or contact support.");
  }
  return { replayed: false, data: result.data ?? result };
}
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isSafeMinor = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000_000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  if (Deno.env.get("ESCROWPAY_INSPECTION_ENABLED") !== "true") return reply({ error: "EscrowPay settlement is not enabled." }, 503);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const platformPartyId = Deno.env.get("ESCROWPAY_PLATFORM_PARTY_ID");
  const platformPayoutAccountId = Deno.env.get("ESCROWPAY_PLATFORM_PAYOUT_ACCOUNT_ID");
  if (!url || !anon || !service || !platformPartyId || !platformPayoutAccountId) return reply({ error: "EscrowPay server configuration is incomplete." }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply({ error: "Authentication required" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
  try {
    const body = await req.json().catch(() => ({})) as { bookingId?: string };
    const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
    if (!isUuid(bookingId)) return reply({ error: "A valid bookingId is required" }, 400);
    const { data: booking, error } = await admin.from("inspection_bookings").select("id,property_id,agent_user_id,tenant_user_id,workflow_state,payment_state,settlement_state,total_due_minor,agent_fee_minor,platform_fee_minor,currency,escrowpay_transaction_id,qr_scanned_at,gps_verified_at,agent_confirmed_at,tenant_confirmed_at,dispute_reason,escrowpay_agent_payout_completed_at,escrowpay_platform_payout_completed_at").eq("id", bookingId).single();
    if (error || !booking) return reply({ error: "Booking not found" }, 404);
    const { data: canManage } = await userClient.rpc("can_manage_property", { _property_id: booking.property_id, _user_id: auth.user.id });
    const { data: isAdmin } = await userClient.rpc("is_admin", { _user_id: auth.user.id });
    if (!canManage && !isAdmin && booking.agent_user_id !== auth.user.id) return reply({ error: "Only the listing manager or administrator can release this escrow." }, 403);

    if (booking.workflow_state === "disputed" || booking.settlement_state === "disputed" || booking.dispute_reason) return reply({ error: "This booking is disputed. Escrow release is blocked." }, 409);
    if (booking.settlement_state === "paid" && booking.workflow_state === "completed") return reply({ accepted: true, settlementState: "paid", message: "Settlement is already completed." });
    if (booking.payment_state !== "paid" || booking.workflow_state !== "ready_for_release" || !booking.qr_scanned_at || !booking.gps_verified_at || !booking.agent_confirmed_at || !booking.tenant_confirmed_at) {
      return reply({ error: "Escrow is not eligible. QR, GPS, payment and both attendance confirmations are required." }, 409);
    }
    if (!booking.escrowpay_transaction_id) return reply({ error: "No EscrowPay transaction is linked to this booking." }, 409);

    const managerFee = Number(booking.agent_fee_minor ?? 0);
    const platformFee = Number(booking.platform_fee_minor ?? 100000);
    if (!isSafeMinor(managerFee) || !isSafeMinor(platformFee) || !isSafeMinor(Number(booking.total_due_minor)) || managerFee + platformFee !== Number(booking.total_due_minor) || platformFee !== 100000 || booking.currency !== "NGN") {
      return reply({ error: "Booking fee snapshot is inconsistent. Contact support." }, 409);
    }

    // Verify platform payout account before any release.
    const { data: platformLink, error: platformLinkError } = await admin.from("escrowpay_party_links")
      .select("party_id,payout_account_id,party_status,payout_account_status").eq("party_id", platformPartyId).maybeSingle();
    if (platformLinkError) throw platformLinkError;
    if (!platformLink?.party_id || platformLink.party_status !== "verified" || platformLink.payout_account_id !== platformPayoutAccountId || platformLink.payout_account_status !== "verified") {
      return reply({ error: "TrueStay payout account is not verified. Release cannot be started." }, 409);
    }

    let managerPartyId: string | null = null;
    if (managerFee > 0) {
      const { data: managerLink, error: managerLinkError } = await admin.from("escrowpay_party_links").select("party_id,payout_account_id,party_status,payout_account_status").eq("user_id", booking.agent_user_id).maybeSingle();
      if (managerLinkError) throw managerLinkError;
      if (!managerLink?.party_id || managerLink.party_status !== "verified" || !managerLink.payout_account_id || managerLink.payout_account_status !== "verified") {
        return reply({ error: "The recipient's EscrowPay party or payout account is not verified." }, 409);
      }
      managerPartyId = managerLink.party_id;
    }

    // Idempotency: if payouts already completed, do not re-release.
    const agentDone = managerFee === 0 || Boolean(booking.escrowpay_agent_payout_completed_at);
    const platformDone = Boolean(booking.escrowpay_platform_payout_completed_at);
    if (agentDone && platformDone) {
      await admin.from("inspection_bookings").update({ settlement_state: "paid", workflow_state: "completed", updated_at: new Date().toISOString() }).eq("id", booking.id);
      return reply({ accepted: true, settlementState: "paid", message: "Settlement is already completed." });
    }

    // Mark processing before calling provider to reduce duplicate concurrent release attempts.
    const { data: lock, error: lockError } = await admin.from("inspection_bookings")
      .update({ settlement_state: "processing", updated_at: new Date().toISOString() })
      .eq("id", booking.id).in("settlement_state", ["eligible", "pending_provider_approval", "processing"]).eq("workflow_state", "ready_for_release")
      .select("id,settlement_state").maybeSingle();
    if (lockError) throw lockError;
    if (!lock) return reply({ error: "This booking cannot be released in its current state." }, 409);

    const reference = `TS-INSP-${booking.id.replaceAll("-", "").slice(0, 24)}`;
    // Release manager first (if any), then platform. Stable idempotency keys allow safe retries.
    if (managerFee > 0 && managerPartyId && !booking.escrowpay_agent_payout_completed_at) {
      await release(booking.escrowpay_transaction_id, managerFee, managerPartyId, `${reference}-release-manager`);
    }
    if (!booking.escrowpay_platform_payout_completed_at) {
      await release(booking.escrowpay_transaction_id, platformFee, managerFee > 0 ? platformPartyId : null, `${reference}-release-platform`);
    }

    await admin.from("inspection_booking_events").insert({ booking_id: booking.id, actor_user_id: auth.user.id, event_type: "escrow_release_requested", event_data: { provider: "escrowpay", manager_fee_minor: managerFee, platform_fee_minor: platformFee, transaction_id: booking.escrowpay_transaction_id } });
    return reply({ accepted: true, settlementState: "processing", message: "EscrowPay release requests were submitted. Final completion depends on EscrowPay payout webhooks." });
  } catch (error) {
    console.error("EscrowPay inspection release failed", error);
    return reply({ error: "Escrow release could not be started. Please try again or contact support." }, 502);
  }
});
