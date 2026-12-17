"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { IntroVideo } from "@/components/intro-video";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  ChatIcon,
  CheckIcon,
  HomeIcon,
  InfoIcon,
  KeyIcon,
  MapPinIcon,
  SparklesIcon,
  TagIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";

type ListingTab = "active" | "draft" | "inactive";

type ListingIcon = typeof HomeIcon;

type DashboardListing = {
  id: string;
  title: string;
  area: string;
  city: string;
  price: string;
  pricePeriod?: string;
  meta: string;
  adType: string;
  status: string;
  tab: ListingTab;
  metrics: {
    leads: number;
    messages: number;
    visits: number;
  };
  tone: "red" | "navy" | "teal" | "gold" | "plum";
  icon: ListingIcon;
};

const TAB_OPTIONS: readonly { id: ListingTab; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "inactive", label: "Inactive" },
];

const LISTINGS: readonly DashboardListing[] = [
  {
    id: "lekki-2bhk",
    title: "2 BHK Apartment in Lekki Phase 1",
    area: "Lekki Phase 1",
    city: "Lagos",
    price: "₦2,500,000",
    pricePeriod: "/ year",
    meta: "2 BHK · Residential · Rent",
    adType: "Rent",
    status: "Active",
    tab: "active",
    metrics: { leads: 24, messages: 11, visits: 6 },
    tone: "red",
    icon: HomeIcon,
  },
  {
    id: "wuse-duplex",
    title: "3 BHK Duplex in Wuse 2",
    area: "Wuse 2",
    city: "Abuja",
    price: "₦85,000,000",
    pricePeriod: "/ sale",
    meta: "3 BHK · Residential · Resale",
    adType: "Resale",
    status: "Active",
    tab: "active",
    metrics: { leads: 18, messages: 7, visits: 4 },
    tone: "navy",
    icon: BuildingIcon,
  },
  {
    id: "yaba-flat",
    title: "1 BHK Flat in Yaba",
    area: "Yaba",
    city: "Lagos",
    price: "₦1,800,000",
    pricePeriod: "/ year",
    meta: "1 BHK · Residential · Rent",
    adType: "Rent",
    status: "Active",
    tab: "active",
    metrics: { leads: 31, messages: 14, visits: 9 },
    tone: "teal",
    icon: KeyIcon,
  },
  {
    id: "gra-mini-flat",
    title: "Mini Flat in Old GRA",
    area: "Old GRA",
    city: "Port Harcourt",
    price: "₦1,200,000",
    pricePeriod: "/ year",
    meta: "1 BHK · Residential · Rent",
    adType: "Rent",
    status: "Draft",
    tab: "draft",
    metrics: { leads: 0, messages: 0, visits: 0 },
    tone: "gold",
    icon: HomeIcon,
  },
  {
    id: "ajah-land",
    title: "Residential Land in Ajah",
    area: "Ajah",
    city: "Lagos",
    price: "₦18,000,000",
    pricePeriod: "/ sale",
    meta: "Land · Resale",
    adType: "Resale",
    status: "Draft",
    tab: "draft",
    metrics: { leads: 0, messages: 0, visits: 0 },
    tone: "plum",
    icon: MapPinIcon,
  },
  {
    id: "owerri-self-contained",
    title: "Self-contained in Owerri",
    area: "New Owerri",
    city: "Owerri",
    price: "₦650,000",
    pricePeriod: "/ year",
    meta: "Studio · Residential · Rent",
    adType: "Rent",
    status: "Rented",
    tab: "inactive",
    metrics: { leads: 42, messages: 19, visits: 12 },
    tone: "red",
    icon: HomeIcon,
  },
  {
    id: "ikeja-shop",
    title: "Shop Space in Ikeja",
    area: "Ikeja",
    city: "Lagos",
    price: "₦3,500,000",
    pricePeriod: "/ year",
    meta: "Shop · Commercial · Rent",
    adType: "Rent",
    status: "Paused",
    tab: "inactive",
    metrics: { leads: 15, messages: 5, visits: 2 },
    tone: "gold",
    icon: TagIcon,
  },
];

const PERKS = [
  {
    title: "Dedicated relationship manager",
    copy: "A named contact helps you position your property, price it well and follow up on serious enquiries.",
    icon: UserIcon,
  },
  {
    title: "Field visit assistance",
    copy: "Get help arranging visits, photos and on-site checks so your listing is accurate and inspection-ready.",
    icon: MapPinIcon,
  },
  {
    title: "Priority visibility",
    copy: "Complete listings are surfaced to more matching tenants and buyers searching across Nigeria.",
    icon: SparklesIcon,
  },
] as const;

export function DashboardClient() {
  const [activeTab, setActiveTab] = useState<ListingTab>("active");
  const tabRefs = useRef<Record<ListingTab, HTMLButtonElement | null>>({
    active: null,
    draft: null,
    inactive: null,
  });

  const counts = {
    active: LISTINGS.filter((listing) => listing.tab === "active").length,
    draft: LISTINGS.filter((listing) => listing.tab === "draft").length,
    inactive: LISTINGS.filter((listing) => listing.tab === "inactive").length,
  } satisfies Record<ListingTab, number>;

  const visibleListings = LISTINGS.filter((listing) => listing.tab === activeTab);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentTab: ListingTab) {
    const order = TAB_OPTIONS.map((tab) => tab.id);
    const currentIndex = order.indexOf(currentTab);
    let nextIndex = currentIndex;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = order.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = order[nextIndex];
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  return (
    <main className="home sd-page">
      <SiteHeader />

      <section className="sd-hero" aria-labelledby="dashboard-title">
        <div className="sd-hero-inner">
          <div className="sd-hero-media">
            <IntroVideo
              src="/media/property-poster-post-free.webm"
              className="sd-hero-video"
            />
            <span className="sd-hero-media-tag">
              <SparklesIcon width={13} height={13} />
              Free listing walkthrough
            </span>
          </div>

          <div className="sd-hero-copy">
            <p className="eyebrow">FREE PROPERTY LISTING</p>
            <h1 id="dashboard-title">List your property for free — in minutes.</h1>
            <p>
              Showcase your home, land or commercial space to serious tenants and buyers across
              Nigeria. Posting is free, and you stay in control of every enquiry.
            </p>

            <div className="sd-hero-actions">
              <Link className="btn btn-primary sd-hero-cta" href="/list-property">
                Start your free listing
                <ArrowRightIcon width={17} height={17} />
              </Link>
              <Link className="btn btn-secondary" href="#my-listings">
                View my listings
              </Link>
            </div>

            <ul className="sd-hero-points" aria-label="Listing benefits">
              <li>
                <CheckIcon width={14} height={14} />
                4 quick steps
              </li>
              <li>
                <CheckIcon width={14} height={14} />
                Add up to 6 photos
              </li>
              <li>
                <CheckIcon width={14} height={14} />
                Track leads, messages &amp; visits
              </li>
            </ul>
          </div>
        </div>
      </section>

      <div className="section-inner sd-main">
        <section className="sd-listings" id="my-listings" aria-labelledby="my-listings-title">
          <div className="sd-listings-head">
            <div>
              <p className="eyebrow">SELLER HUB</p>
              <h2 id="my-listings-title">My Listings</h2>
              <p>Track how every property is performing and pick up where you left off.</p>
            </div>
            <Link className="btn btn-secondary btn-sm sd-post-link" href="/list-property">
              Post new listing
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>

          <div className="sd-tabs" role="tablist" aria-label="My listings categories">
            {TAB_OPTIONS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(element) => {
                    tabRefs.current[tab.id] = element;
                  }}
                  type="button"
                  role="tab"
                  id={`listing-tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls="my-listings-panel"
                  tabIndex={selected ? 0 : -1}
                  className="sd-tab"
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                >
                  {tab.label}
                  <span className="sd-tab-count" aria-label={`${counts[tab.id]} listings`}>
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            id="my-listings-panel"
            role="tabpanel"
            aria-labelledby={`listing-tab-${activeTab}`}
            className="sd-listings-panel"
          >
            {visibleListings.length > 0 ? (
              <div className="sd-listing-grid">
                {visibleListings.map((listing) => {
                  const ListingIcon = listing.icon;
                  const statusClass =
                    listing.tab === "active"
                      ? "sd-status-active"
                      : listing.tab === "draft"
                        ? "sd-status-draft"
                        : "sd-status-inactive";

                  return (
                    <article className="sd-listing-card" key={listing.id}>
                      <div
                        className={`sd-listing-media sd-tone-${listing.tone}`}
                        aria-hidden="true"
                      >
                        <span className="sd-listing-badge">{listing.adType}</span>
                        <ListingIcon className="sd-listing-art" width={76} height={76} />
                      </div>

                      <span className={`sd-status ${statusClass}`}>
                        <span className="sd-status-dot" aria-hidden="true" />
                        {listing.status}
                      </span>

                      <div className="sd-listing-body">
                        <div>
                          <p className="sd-listing-location">
                            <MapPinIcon width={13} height={13} />
                            {listing.area}, {listing.city}
                          </p>
                          <h3>{listing.title}</h3>
                          <p className="sd-listing-price">
                            {listing.price}
                            {listing.pricePeriod && <span>{listing.pricePeriod}</span>}
                          </p>
                          <p className="sd-listing-meta">{listing.meta}</p>
                        </div>

                        <div className="sd-metrics" aria-label={`${listing.title} performance`}>
                          <div className="sd-metric">
                            <UsersIcon width={16} height={16} />
                            <strong>{listing.metrics.leads}</strong>
                            <span>Leads</span>
                          </div>
                          <div className="sd-metric">
                            <ChatIcon width={16} height={16} />
                            <strong>{listing.metrics.messages}</strong>
                            <span>Messages</span>
                          </div>
                          <div className="sd-metric">
                            <CalendarIcon width={16} height={16} />
                            <strong>{listing.metrics.visits}</strong>
                            <span>Visits</span>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="sd-empty">
                <strong>No {activeTab} listings yet</strong>
                <p>Start a free listing and it will appear here as you build it.</p>
                <Link className="btn btn-primary btn-sm" href="/list-property">
                  Post a property
                  <ArrowRightIcon width={15} height={15} />
                </Link>
              </div>
            )}
          </div>

          <p className="sd-demo-note">
            <InfoIcon width={14} height={14} />
            Sample listings and metrics are shown in this preview. Live listing management will
            connect once the backend listing workflow is enabled.
          </p>
        </section>

        <section className="sd-conversion" aria-labelledby="conversion-title">
          <div className="sd-section-head">
            <p className="eyebrow">MORE VISIBILITY</p>
            <h2 id="conversion-title">Stand out and get more from every listing.</h2>
            <p>Complete listings are easier to find, easier to trust and easier to act on.</p>
          </div>

          <div className="sd-conversion-grid">
            <div className="sd-chart-card">
              <div className="sd-chart-head">
                <div>
                  <p className="eyebrow">LISTING VISIBILITY</p>
                  <h3>Standard vs TrueStay listing</h3>
                </div>
                <span className="sd-chart-pill">Visibility gain</span>
              </div>

              <div
                className="sd-chart"
                role="img"
                aria-label="Visibility comparison: standard listing 10 percent, TrueStay listing 90 percent."
              >
                <div className="sd-chart-row">
                  <span className="sd-chart-label">Standard listing</span>
                  <span className="sd-chart-track">
                    <span className="sd-chart-fill sd-chart-fill-low" />
                  </span>
                  <strong className="sd-chart-value">10%</strong>
                </div>
                <div className="sd-chart-row">
                  <span className="sd-chart-label">TrueStay listing</span>
                  <span className="sd-chart-track">
                    <span className="sd-chart-fill sd-chart-fill-high" />
                  </span>
                  <strong className="sd-chart-value sd-chart-value-high">90%</strong>
                </div>
              </div>

              <div className="sd-chart-foot">
                <strong>90% visibility with a complete TrueStay listing</strong>
                <p>
                  Adding clear photos, accurate details and the right ad type helps more matching
                  tenants and buyers discover your property.
                </p>
              </div>
            </div>

            <div className="sd-perks">
              <h3>Extra support, built in.</h3>
              <p>We help you get the most from your listing from first photo to final visit.</p>

              <ul className="sd-perks-list">
                {PERKS.map((perk) => {
                  const PerkIcon = perk.icon;
                  return (
                    <li className="sd-perk" key={perk.title}>
                      <span className="sd-perk-icon" aria-hidden="true">
                        <PerkIcon width={18} height={18} />
                      </span>
                      <div>
                        <strong>{perk.title}</strong>
                        <p>{perk.copy}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Link className="btn btn-primary sd-perks-cta" href="/list-property">
                Start your free listing
                <ArrowRightIcon width={16} height={16} />
              </Link>
            </div>
          </div>
        </section>
      </div>

      <SiteFooter />
    </main>
  );
}
