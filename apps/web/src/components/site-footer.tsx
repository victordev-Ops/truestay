import Image from "next/image";
import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer" id="site-footer">
      <div className="site-footer-inner">
        <div className="footer-grid">
          <div className="footer-brand" id="about">
            <Image
              src="/brand/truestay-logo-dark.svg"
              alt="TrueStay"
              width={148}
              height={44}
              unoptimized
              className="footer-logo"
            />
            <p>
              TrueStay is a Nigeria-focused property marketplace connecting tenants, buyers,
              landlords, agents and artisans through one trusted platform.
            </p>
            <p className="footer-brand-note">
              Verification-first. Transparent by design. Built for the way people find and
              manage property in Nigeria.
            </p>
          </div>

          <div className="footer-column">
            <h2>Explore</h2>
            <Link href="/?purpose=sale#available-properties">Buy property</Link>
            <Link href="/?purpose=rent#available-properties">Rent property</Link>
            <Link href="/signup">Post your property</Link>
          </div>

          <div className="footer-column">
            <h2>Services</h2>
            <Link href="/#home-services">Home services</Link>
            <Link href="/#bills">Bills &amp; utilities</Link>
            <Link href="/services">Artisan marketplace</Link>
          </div>

          <div className="footer-column" id="help">
            <h2>Help &amp; support</h2>
            <Link href="/account#messages">Messages</Link>
            <Link href="/account#bookings">Bookings &amp; inspections</Link>
            <Link href="/#payments-protection">Payments &amp; protection</Link>
            <Link href="/#bills">Utility payments</Link>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} TrueStay. All rights reserved.</p>
          <p>Property discovery, verification, inspections and home services.</p>
        </div>
      </div>
    </footer>
  );
}
