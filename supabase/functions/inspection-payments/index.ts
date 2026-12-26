import { createClient } from "npm:@supabase/supabase-js@2";

const API_BASE = "https://production-business-api.escrowpay.app/api/v1";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function escrowRequest(path: string, method: string, body?: unknown, idempotencyKey?: string) {
  const key = Deno.env.get("ESCROWPAY_API_KEY");
  if (!key) throw new Error("EscrowPay API key is not configured on the server.");
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "X-API-Key": key,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    console.error("EscrowPay API error", { path, status: response.status, code: payload?.error?.code ?? payload?.code });
    throw new Error(payload?.message ?? payload?.error?.message ?? `EscrowPay request failed (${response.status}).`);
  }
  return payload.data ?? payload;
}

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isSafeMinor = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000_000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  if (Deno.env.get("ESCROWPAY_INSPECTION_ENABLED") !== "true") return reply({ error: "EscrowPay inspection payments are not enabled. Complete sandbox onboarding and UAT first." }, 503);

  let lockedBookingId = "";
  let resetAdmin: ReturnType<typeof createClient> | null = null;
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const appUrl = Deno.env.get("APP_BASE_URL");
  const platformPartyId = Deno.env.get("ESCROWPAY_PLATFORM_PARTY_ID");
  const platformPayoutAccountId = Deno.env.get("ESCROWPAY_PLATFORM_PAYOUT_ACCOUNT_ID");
  if (!url || !anon || !service || !appUrl || !platformPartyId || !platformPayoutAccountId) return reply({ error: "EscrowPay server configuration is incomplete." }, 500);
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
    const { data: booking, error: bookingError } = await admin.from("inspection_bookings")
      .select("id,tenant_user_id,agent_user_id,property_id,workflow_state,payment_state,total_due_minor,agent_fee_minor,platform_fee_minor,currency,property_label,escrowpay_transaction_id,scheduled_at,availability_end_at")
      .eq("id", bookingId).single();
    if (bookingError || !booking) return reply({ error: "Booking not found" }, 404);
    if (booking.tenant_user_id !== auth.user.id) return reply({ error: "Only the requesting tenant can pay" }, 403);
    if (booking.workflow_state !== "accepted_awaiting_payment" || !["unpaid", "pending", "failed"].includes(booking.payment_state)) return reply({ error: "This booking is not awaiting payment." }, 409);
    if (booking.payment_state !== "pending" && new Date(booking.availability_end_at ?? booking.scheduled_at).getTime() <= Date.now()) return reply({ error: "This inspection request has expired. Please book again." }, 409);
    const total = Number(booking.total_due_minor ?? 0);
    const managerFee = Number(booking.agent_fee_minor ?? 0);
    const platformFee = Number(booking.platform_fee_minor ?? 100000);
    if (!isSafeMinor(total) || !isSafeMinor(managerFee) || !isSafeMinor(platformFee) || total < 100000 || total !== managerFee + platformFee || platformFee !== 100000) return reply({ error: "The inspection amount is invalid. Please contact support." }, 409);
    if (booking.currency !== "NGN") return reply({ error: "Only NGN inspection payments are supported." }, 409);

    // Reuse an existing valid pending checkout for this booking (idempotent retry).
    const { data: existing, error: existingError } = await admin.from("inspection_payment_intents")
      .select("id,status,checkout_url,provider_reference,provider_transaction_id,amount_minor")
      .eq("booking_id", bookingId).eq("provider", "escrowpay").eq("status", "pending")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existingError) throw existingError;
    if (existing?.checkout_url && existing.provider_transaction_id && Number(existing.amount_minor) === total) {
      return reply({ checkoutUrl: existing.checkout_url, reference: existing.provider_reference, reused: true });
    }

    if (booking.payment_state === "pending") return reply({ error: "Your payment is already being processed. Refresh in a moment." }, 409);

    // A failed charge may leave the provider transaction open. Reuse it so the tenant cannot fund two transactions.
    const { data: previous, error: previousError } = await admin.from("inspection_payment_intents")
      .select("id,checkout_url,provider_reference,provider_transaction_id")
      .eq("booking_id", bookingId).eq("provider", "escrowpay").order("created_at", { ascending: false });
    if (previousError) throw previousError;
    const last = previous?.[0];
    if (booking.payment_state === "failed" && last?.provider_transaction_id && last.checkout_url) {
      const live = await escrowRequest(`/transactions/${encodeURIComponent(last.provider_transaction_id)}`, "GET");
      const liveStatus = String(live.status ?? "").toLowerCase();
      if (liveStatus === "funded") return reply({ error: "EscrowPay has received this payment. Confirmation is pending; do not pay again." }, 409);
      if (!["expired", "cancelled"].includes(liveStatus)) {
        const { error: intentError } = await admin.from("inspection_payment_intents").update({ status: "pending" }).eq("id", last.id);
        if (intentError) throw intentError;
        const { error: resumeError } = await admin.from("inspection_bookings").update({ payment_state: "pending" }).eq("id", bookingId).eq("payment_state", "failed");
        if (resumeError) throw resumeError;
        return reply({ checkoutUrl: last.checkout_url, reference: last.provider_reference, reused: true });
      }
    }

    const { data: tenantLink, error: tenantLinkError } = await admin.from("escrowpay_party_links")
      .select("party_id,party_status").eq("user_id", auth.user.id).maybeSingle();
    if (tenantLinkError) throw tenantLinkError;
    if (!tenantLink?.party_id || tenantLink.party_status !== "verified") return reply({ error: "Your EscrowPay identity setup is incomplete. Please contact TrueStay support." }, 409);

    let beneficiaries: Array<{ party_id: string; amount_minor: number; payout_account_id: string }> = [];
    if (managerFee > 0) {
      const { data: managerLink, error: managerLinkError } = await admin.from("escrowpay_party_links")
        .select("party_id,payout_account_id,party_status,payout_account_status")
        .eq("user_id", booking.agent_user_id).maybeSingle();
      if (managerLinkError) throw managerLinkError;
      if (!managerLink?.party_id || managerLink.party_status !== "verified" || !managerLink.payout_account_id || managerLink.payout_account_status !== "verified") {
        return reply({ error: "The listing manager has not completed EscrowPay recipient verification. The tenant cannot be charged until this is resolved." }, 409);
      }
      beneficiaries = [
        { party_id: managerLink.party_id, amount_minor: managerFee, payout_account_id: managerLink.payout_account_id },
        { party_id: platformPartyId, amount_minor: platformFee, payout_account_id: platformPayoutAccountId },
      ];
    } else {
      // No manager fee: TrueStay is the sole beneficiary and still needs a verified payout account.
      beneficiaries = [];
    }

    // Each new attempt needs its own reference and idempotency keys.
    const attempt = (previous?.length ?? 0) + 1;
    const reference = `TS-INSP-${bookingId.replaceAll("-", "").slice(0, 24)}${attempt > 1 ? `-${attempt}` : ""}`;
    // Concurrency guard: only one process may move this booking from unpaid -> pending.
    const { data: lockBooking, error: lockError } = await admin.from("inspection_bookings")
      .update({ payment_state: "pending", payment_reference: reference, escrowpay_transaction_id: null, updated_at: new Date().toISOString() })
      .eq("id", bookingId).eq("workflow_state", "accepted_awaiting_payment").in("payment_state", ["unpaid", "failed"])
      .select("id").maybeSingle();
    if (lockError) throw lockError;
    if (!lockBooking) {
      const { data: raced } = await admin.from("inspection_payment_intents")
        .select("checkout_url,provider_reference,amount_minor,provider_transaction_id")
        .eq("booking_id", bookingId).eq("provider", "escrowpay").eq("status", "pending")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (raced?.checkout_url && raced.provider_transaction_id && Number(raced.amount_minor) === total) {
        return reply({ checkoutUrl: raced.checkout_url, reference: raced.provider_reference, reused: true });
      }
      return reply({ error: "A payment attempt is already in progress. Refresh and try again." }, 409);
    }

    lockedBookingId = bookingId;
    resetAdmin = admin;

    const transactionBody: Record<string, unknown> = {
      type: "standard",
      amount_minor: total,
      currency: "NGN",
      funding_mode: "exact",
      payer: { party_id: tenantLink.party_id },
      external_reference: reference,
      release_policy: "manual_only",
      refund_policy: "manual_only",
      escrow_hold_resolution: "buyer",
      payout_preference: "automatic",
    };
    if (managerFee > 0) transactionBody.beneficiaries = beneficiaries;
    else transactionBody.beneficiary = { party_id: platformPartyId, payout_account_id: platformPayoutAccountId };

    const created = await escrowRequest("/transactions", "POST", transactionBody, `${reference}-create`);
    const transactionId = String(created.id ?? created.transaction_id ?? "");
    const version = Number(created.version);
    if (!transactionId || !Number.isSafeInteger(version) || version < 1) {
      await admin.from("inspection_bookings").update({ payment_state: "unpaid", updated_at: new Date().toISOString() }).eq("id", bookingId).eq("payment_state", "pending").is("escrowpay_transaction_id", null);
      throw new Error("EscrowPay did not return a valid transaction.");
    }

    await escrowRequest(`/transactions/${encodeURIComponent(transactionId)}/activate`, "POST", { version }, `${reference}-activate`);
    const checkout = await escrowRequest(`/transactions/${encodeURIComponent(transactionId)}/checkout-sessions`, "POST", {
      allowed_channels: ["bank_transfer"],
      success_url: `${appUrl.replace(/\/$/, "")}/inspection/payment-return?booking=${encodeURIComponent(bookingId)}`,
      cancel_url: `${appUrl.replace(/\/$/, "")}/inspection/payment-return?booking=${encodeURIComponent(bookingId)}&cancelled=1`,
    }, `${reference}-checkout`);
    const checkoutUrl = String(checkout.hosted_url ?? checkout.url ?? "");
    if (!checkoutUrl) {
      await admin.from("inspection_bookings").update({ payment_state: "unpaid", updated_at: new Date().toISOString() }).eq("id", bookingId).eq("payment_state", "pending").is("escrowpay_transaction_id", null);
      throw new Error("EscrowPay did not return a hosted checkout URL.");
    }

    const { error: insertError } = await admin.from("inspection_payment_intents").insert({
      booking_id: bookingId,
      tenant_user_id: auth.user.id,
      provider: "escrowpay",
      provider_reference: reference,
      provider_transaction_id: transactionId,
      amount_minor: total,
      currency: "NGN",
      checkout_url: checkoutUrl,
      provider_payload: { transaction_id: transactionId, checkout_session_id: checkout.id ?? null, provider: "escrowpay" },
    });
    if (insertError?.code === "23505") {
      const { data: racedIntent } = await admin.from("inspection_payment_intents").select("checkout_url,provider_reference,amount_minor,provider_transaction_id").eq("provider_reference", reference).maybeSingle();
      if (racedIntent?.checkout_url && racedIntent.provider_transaction_id) {
        await admin.from("inspection_bookings").update({ payment_state: "pending", payment_reference: racedIntent.provider_reference, escrowpay_transaction_id: racedIntent.provider_transaction_id, updated_at: new Date().toISOString() }).eq("id", bookingId);
        return reply({ checkoutUrl: racedIntent.checkout_url, reference: racedIntent.provider_reference, provider: "escrowpay", reused: true });
      }
    }
    if (insertError) {
      // Provider transaction may already exist. Keep booking pending with transaction id for reconciliation; do not create a duplicate.
      await admin.from("inspection_bookings").update({ payment_state: "pending", payment_reference: reference, escrowpay_transaction_id: transactionId, updated_at: new Date().toISOString() }).eq("id", bookingId);
      await admin.from("inspection_booking_events").insert({ booking_id: bookingId, actor_user_id: auth.user.id, event_type: "payment_intent_persist_failed", event_data: { provider: "escrowpay", reference, transaction_id: transactionId, amount_minor: total } });
      throw insertError;
    }
    const { error: updateError } = await admin.from("inspection_bookings").update({
      payment_state: "pending",
      payment_reference: reference,
      escrowpay_transaction_id: transactionId,
      updated_at: new Date().toISOString(),
    }).eq("id", bookingId);
    if (updateError) {
      await admin.from("inspection_booking_events").insert({ booking_id: bookingId, actor_user_id: auth.user.id, event_type: "payment_booking_update_failed", event_data: { provider: "escrowpay", reference, transaction_id: transactionId } });
      throw updateError;
    }
    const { error: eventError } = await admin.from("inspection_booking_events").insert({ booking_id: bookingId, actor_user_id: auth.user.id, event_type: "payment_pending", event_data: { provider: "escrowpay", reference, transaction_id: transactionId, amount_minor: total, channel: "bank_transfer" } });
    if (eventError) console.error("inspection payment event insert failed", eventError);
    return reply({ checkoutUrl, reference, provider: "escrowpay", channel: "bank_transfer" });
  } catch (error) {
    console.error("inspection EscrowPay initialization failed", error);
    // Release our own lock if no provider transaction was recorded. Same idempotency keys make the retry safe.
    if (resetAdmin && lockedBookingId) {
      const { error: resetError } = await resetAdmin.from("inspection_bookings").update({ payment_state: "unpaid" })
        .eq("id", lockedBookingId).eq("payment_state", "pending").is("escrowpay_transaction_id", null);
      if (resetError) console.error("could not reset payment lock", resetError);
    }
    return reply({ error: "Unable to initialize EscrowPay checkout. Please try again or contact support." }, 502);
  }
});
