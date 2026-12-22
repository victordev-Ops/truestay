import { useState } from "react";
import { ChevronDownIcon } from "./icons";
import { destinationFromHref } from "./navigation";
import type { NavigationHandler } from "./discovery-feed";

export function SiteFooter({ onNavigate }: { onNavigate: NavigationHandler }) {
  const [exploreOpen, setExploreOpen] = useState(true);

  function link(href: string, label: string) {
    return (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          const destination = destinationFromHref(href);
          if (destination) onNavigate(destination);
        }}
      >
        {label}
      </a>
    );
  }

  return (
    <footer className="site-footer" id="site-footer">
      <div className="site-footer-inner">
        <div className="footer-grid">
          <div className="footer-brand" id="about">
            <img
              src="/brand/truestay-logo-dark.svg"
              alt="TrueStay"
              width={142}
              height={42}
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
              {link("/properties?purpose=sale", "Buy property")}
              {link("/properties?purpose=rent", "Rent property")}
              {link("/properties?view=featured", "Featured properties")}
              {link("/properties", "Search properties")}
              {link("/list-property", "Post your property")}
            </div>
          </div>

          <div className="footer-column">
            <h2>Services</h2>
            {link("/#home-services", "Home services")}
            {link("/bills", "Rent & bill payments")}
            {link("/services", "Artisan marketplace")}
          </div>

          <div className="footer-column" id="help">
            <h2>Help &amp; support</h2>
            <a
              href="/account"
              onClick={(event) => {
                event.preventDefault();
                onNavigate({ view: "account" });
              }}
            >
              Account settings
            </a>
            {link("/properties", "Search properties")}
            {link("/bills", "Rent & bill payments")}
            {link("/list-property", "List your property")}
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
