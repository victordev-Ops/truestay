import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(bLat - aLat), dLng = radians(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "Server configuration incomplete" }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply({ error: "Authentication required" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
  try {
    const body = await req.json().catch(() => ({})) as { bookingId?: string; latitude?: number; longitude?: number; accuracyM?: number };
    const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
    const lat = Number(body.latitude), lng = Number(body.longitude), accuracy = Math.ceil(Number(body.accuracyM));
    if (!isUuid(bookingId)) return reply({ error: "A valid bookingId is required" }, 400);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) return reply({ error: "Valid GPS coordinates are required." }, 400);
    if (!Number.isFinite(accuracy) || accuracy < 0) return reply({ error: "A valid GPS accuracy value is required." }, 400);
    if (accuracy > 100) return reply({ error: "GPS accuracy is too low. Move to a clearer location and try again (100 metres accuracy or better required)." }, 422);

    const { data: booking, error } = await admin.from("inspection_bookings").select("id,property_id,agent_user_id,payment_state,workflow_state,qr_scanned_at,gps_verified_at").eq("id", bookingId).single();
    if (error || !booking) return reply({ error: "Booking not found" }, 404);
    if (booking.agent_user_id !== auth.user.id) return reply({ error: "Only the assigned listing manager can submit inspection GPS." }, 403);
    if (booking.payment_state !== "paid") return reply({ error: "A verified paid booking is required before GPS verification." }, 409);
    if (booking.workflow_state !== "awaiting_confirmation" || !booking.qr_scanned_at) return reply({ error: "A successful QR scan is required before GPS verification." }, 409);
    if (booking.gps_verified_at) return reply({ verified: true, alreadyVerified: true, message: "GPS has already been verified for this inspection." });

    const { data: privateDetails, error: privateError } = await admin.from("property_private_details").select("latitude,longitude").eq("property_id", booking.property_id).single();
    if (privateError || privateDetails?.latitude == null || privateDetails?.longitude == null) return reply({ error: "This property does not have a verified private GPS pin." }, 409);
    const propLat = Number(privateDetails.latitude), propLng = Number(privateDetails.longitude);
    if (!Number.isFinite(propLat) || !Number.isFinite(propLng) || propLat < -90 || propLat > 90 || propLng < -180 || propLng > 180) {
      return reply({ error: "The saved property location is invalid. Contact support." }, 409);
    }
    const distance = distanceMeters(lat, lng, propLat, propLng);
    if (distance > 150) return reply({ error: `GPS is approximately ${distance} metres from the property location. You must be within 150 metres.`, distanceM: distance }, 422);
    const { error: saveError } = await admin.rpc("record_inspection_gps_verification", {
      _booking_id: booking.id, _agent_user_id: auth.user.id, _distance_m: distance, _accuracy_m: accuracy,
    });
    if (saveError) {
      console.error("record_inspection_gps_verification failed", saveError);
      return reply({ error: "GPS verification could not be recorded. Please try again." }, 409);
    }
    return reply({ verified: true, distanceM: distance, accuracyM: accuracy });
  } catch (error) {
    console.error("inspection GPS verification failed", error);
    return reply({ error: "GPS verification could not be completed." }, 500);
  }
});
