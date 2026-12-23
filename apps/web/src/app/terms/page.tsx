import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata = { title: "Terms of Use | TrueStay", description: "Terms for using TrueStay and publishing property listings." };

export default function TermsPage() {
  return (
    <main className="home terms-page">
      <SiteHeader />
      <section className="section-inner terms-content">
        <Link href="/" className="detail-back">← Back to TrueStay</Link>
        <p className="eyebrow">TRUEStay</p>
        <h1>Terms of Use</h1>
        <p>These terms explain important responsibilities when using TrueStay. By using the platform, you agree to provide accurate information, use the service lawfully, and respect the rights and privacy of other users.</p>
        <h2>Property listings</h2>
        <p>When you submit a property listing, you confirm that the property details, photos, videos and additional fees are accurate and complete, and that you own the property or have the legal authority of the owner to advertise it. If you act as an agent or representative, you confirm that you are authorised to submit the listing on the owner’s behalf.</p>
        <p>TrueStay may review, restrict or remove listings that appear inaccurate, misleading, incomplete or unauthorised. Publication on TrueStay does not, by itself, verify a user’s identity, ownership or property authorisation.</p>
        <h2>Fees and pricing</h2>
        <p>Users who publish listings must disclose applicable fees and indicate whether each fee is one-time or recurring. Prospective users should review the advertised price, one-time fees and recurring charges before making a decision. A displayed package total is an estimate based on the amounts supplied by the listing publisher.</p>
        <h2>Responsible use</h2>
        <p>Do not submit false information, misuse another person’s content or personal information, or use TrueStay for unlawful activity. Keep your account credentials secure and notify TrueStay if you believe your account has been accessed without permission.</p>
        <p>These platform terms are a general summary and do not replace any property-specific agreement between the parties. Where a separate written agreement applies, review it carefully before signing or making payment.</p>
      </section>
      <SiteFooter />
    </main>
  );
}
