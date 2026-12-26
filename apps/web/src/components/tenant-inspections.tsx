"use client";

import { useCallback, useEffect, useState } from "react";
import { listMyTenantInspections, type InspectionBookingRow, type TrueStaySupabaseClient } from "@truestay/data-access";
import { InspectionWorkflowPanel } from "@/components/inspection-workflow-panel";

export function TenantInspections({ client, userId }: { client: TrueStaySupabaseClient; userId: string }) {
  const [rows, setRows] = useState<InspectionBookingRow[] | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try { setRows(await listMyTenantInspections(client, userId)); setError(""); }
    catch { setError("Your inspections could not be loaded."); }
  }, [client, userId]);
  useEffect(() => {
    void refresh();
    const channel = client.channel(`tenant-hub-inspections-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inspection_bookings", filter: `tenant_user_id=eq.${userId}` }, () => { void refresh(); })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [client, userId, refresh]);
  const properties = new Map((rows ?? []).filter((row) => row.property_id).map((row) => [row.property_id as string, row.property_label ?? "Property inspection"]));
  return <section className="ws-section" aria-label="My inspections">
    <div className="ws-section-head"><div><p className="eyebrow">MY INSPECTIONS</p><h2>Inspection requests</h2></div></div>
    {error && <p className="ws-banner ws-banner-error" role="alert">{error}</p>}
    {!error && rows === null && <p className="ws-banner ws-banner-info">Loading inspections…</p>}
    {rows !== null && properties.size === 0 && <p className="ws-banner ws-banner-info">No inspection requests yet.</p>}
    {[...properties].map(([propertyId, title]) => <article className="ws-prop-card" key={propertyId}><strong>{title}</strong><InspectionWorkflowPanel propertyId={propertyId} propertyTitle={title} triggerOnly /></article>)}
  </section>;
}
