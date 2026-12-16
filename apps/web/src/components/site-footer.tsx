"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ChevronDownIcon } from "./icons";

export function SiteFooter() {
  const [exploreOpen, setExploreOpen] = useState(true);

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
              A property marketplace connecting people to discover, buy and sell homes with
              trusted landlords, agents and home service providers.
            </p>
          </div>

          <div className="footer-column">
            <h2>
              <button
                type="button"
                className="footer-toggle"
                aria-expanded={exploreOpen}
                aria-controls="footer-explore-links"
                onClick={() => setExploreOpen((current) => !current)}
              >
                Explore Property
                <ChevronDownIcon
                  className={exploreOpen ? "is-open" : ""}
                  width={14}
                  height={14}
                />
              </button>
            </h2>
            <div className="footer-links" id="footer-explore-links" hidden={!exploreOpen}>
              <Link href="/properties?purpose=sale">Buy property</Link>
              <Link href="/properties?purpose=rent">Rent property</Link>
              <Link href="/properties?view=featured">Featured properties</Link>
              <Link href="/properties">Search properties</Link>
              <Link href="/list-property">Post your property</Link>
            </div>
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
