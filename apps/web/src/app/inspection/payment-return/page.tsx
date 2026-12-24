import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function InspectionPaymentReturnPage() {
  return <main className="home property-detail-page">
    <SiteHeader />
    <section className="property-detail-hero">
      <div className="section-inner">
        <article className="detail-inspection-panel">
          <span className="detail-eyebrow">PAYMENT STATUS</span>
          <h1>We are confirming your payment</h1>
          <p>Returning from Flutterwave does not by itself confirm payment. TrueStay checks the transaction with Flutterwave's server API and webhook before updating your inspection booking.</p>
          <p>Open your booking again in TrueStay to see the verified status. Do not make a second payment while the first attempt is still being checked.</p>
          <Link className="btn btn-primary" href="/properties">Return to properties</Link>
          <Link className="btn btn-secondary" href="/dashboard">Open your dashboard</Link>
        </article>
      </div>
    </section>
    <SiteFooter />
  </main>;
}
