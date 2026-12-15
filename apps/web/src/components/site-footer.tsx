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
              width={142}
              height={42}
              unoptimized
              className="footer-logo"
            />
            <p>
              A Nigeria-focused property marketplace connecting tenants, buyers, landlords, agents
              and artisans through one trusted platform.
            </p>
          </div>

          <div className="footer-column">
            <h2>Explore</h2>
            <Link href="/properties?purpose=sale">Buy property</Link>
            <Link href="/properties?purpose=rent">Rent property</Link>
            <Link href="/properties?view=featured">Featured properties</Link>
            <Link href="/properties">Search properties</Link>
            <Link href="/list-property">Post your property</Link>
          </div>

          <div className="footer-column">
            <h2>Services</h2>
            <Link href="/#home-services">Home services</Link>
            <Link href="/bills">Rent &amp; bill payments</Link>
            <Link href="/services">Artisan marketplace</Link>
          </div>

          <div className="footer-column" id="help">
            <h2>Help &amp; support</h2>
            <Link href="/account#messages">Messages</Link>
            <Link href="/account#bookings">Bookings &amp; inspections</Link>
            <Link href="/bills">Rent &amp; bill payments</Link>
            <Link href="/list-property">List your property</Link>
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
