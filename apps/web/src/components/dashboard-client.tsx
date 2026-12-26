"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  describeAuthError,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  listManagedPropertiesForUser,
  listOwnRoleVerifications,
  listPublishedProperties,
  listPublishedPropertyImages,
  type ManagedPropertyItem,
  type PublicProperty,
  type OwnershipPartySummary,
  type ProfileSummary,
  type RepresentativeSummary,
  type RoleVerificationSummary,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  roleDisplayName,
  roleWorkspaceInfo,
  type UserRole,
  type VerificationStatus,
} from "@truestay/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { TenantInspections } from "@/components/tenant-inspections";
import { PROFILE_UPDATED_EVENT } from "@/lib/auth";
import { HomePropertyCard } from "@/components/home-property-card";
import { IntroVideo } from "@/components/intro-video";
import {
  describeRecentPropertySearch,
  matchesRecentPropertySearch,
  readRecentPropertySearches,
  readSavedPropertyIds,
  writeSavedPropertyIds,
  type RecentPropertySearch,
} from "@/lib/property-discovery";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { AgentWorkspace } from "@/components/agent-workspace";
import {
  ArrowRightIcon,
  CheckShieldIcon,
  InfoIcon,
  MapPinIcon,
  PlusIcon,
} from "@/components/icons";

type PropertyTab = "all" | "published" | "draft" | "inactive";

function formatMinorPrice(amountMinor: number, currency: string): string {
  const code = (currency || "NGN").trim() || "NGN";
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amountMinor / 100);
  } catch {
    return `${code} ${(amountMinor / 100).toLocaleString("en-NG")}`;
  }
}

function verificationBadgeClass(status: VerificationStatus): string {
  if (status === "verified") return "ws-pill ws-pill-live";
  if (status === "rejected") return "ws-pill ws-pill-warn";
  return "ws-pill ws-pill-muted";
}

function verificationText(status: VerificationStatus): string {
  if (status === "verified") return "Verified";
  if (status === "rejected") return "Needs attention";
  if (status === "pending") return "Pending review";
  return "Unverified";
}

function propertyTabForStatus(status: ManagedPropertyItem["status"]): Exclude<PropertyTab, "all"> {
  if (status === "published") return "published";
  if (status === "draft" || status === "pending_review") return "draft";
  return "inactive";
}

function propertyStatusLabel(status: ManagedPropertyItem["status"]): string {
  return status.replaceAll("_", " ");
}


export function DashboardClient() {
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [authClient, setAuthClient] = useState<TrueStaySupabaseClient | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [verifications, setVerifications] = useState<RoleVerificationSummary[]>([]);
  const [properties, setProperties] = useState<ManagedPropertyItem[]>([]);
  const [ownershipParties, setOwnershipParties] = useState<OwnershipPartySummary[]>([]);
  const [representatives, setRepresentatives] = useState<RepresentativeSummary[]>([]);
  const [activeTab, setActiveTab] = useState<PropertyTab>("all");
  const [savedPropertyIds, setSavedPropertyIds] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<RecentPropertySearch[]>([]);
  const [discoveryProperties, setDiscoveryProperties] = useState<PublicProperty[]>([]);
  const [discoveryImages, setDiscoveryImages] = useState<Record<string, string>>({});
  const [discoveryError, setDiscoveryError] = useState("");

  const loadWorkspace = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setError("Workspace features are not available in this environment yet.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    setSignedOut(false);

    try {
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError && !isAuthSessionMissingError(userError)) {
        setError(
          describeAuthError(
            userError,
            "We couldn’t verify your session. Check your connection and try again.",
          ),
        );
        return;
      }

      const authUser = userData.user;
      if (!authUser) {
        setSignedOut(true);
        setProfile(null);
        setAuthClient(null);
        setAuthUserId(null);
        return;
      }

      setAuthClient(client);
      setAuthUserId(authUser.id);

      const [profileRow, verificationRows] = await Promise.all([
        getOrRecoverProfileSummary(client, authUser.id),
        listOwnRoleVerifications(client, authUser.id),
      ]);

      setProfile(profileRow);
      setVerifications(verificationRows);

      const effectiveRole = profileRow.active_role ?? profileRow.primary_role ?? null;
      if (effectiveRole === "agent" || effectiveRole === "landlord" || effectiveRole === "admin") {
        const managed = await listManagedPropertiesForUser(client, authUser.id);
        setProperties(managed.properties);
        setOwnershipParties(managed.ownershipParties);
        setRepresentatives(managed.representatives);
      } else {
        setProperties([]);
        setOwnershipParties([]);
        setRepresentatives([]);
      }
    } catch (loadError) {
      setError(
        describeAuthError(
          loadError,
          "We couldn’t load your workspace right now. Please try again.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    function handleProfileUpdated() {
      void loadWorkspace();
    }
    window.addEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
  }, [loadWorkspace]);

  useEffect(() => {
    setSavedPropertyIds(readSavedPropertyIds());
    setRecentSearches(readRecentPropertySearches());

    const client = getSupabaseBrowserClient();
    if (!client) return;

    let active = true;
    void listPublishedProperties(client, { limit: 24 })
      .then(async (rows) => {
        if (!active) return;
        setDiscoveryProperties(rows);
        if (!rows.length) return;
        try {
          const images = await listPublishedPropertyImages(client, rows.map((property) => property.id));
          if (!active) return;
          setDiscoveryImages(images.reduce<Record<string, string>>((result, image) => {
            if (!result[image.propertyId]) result[image.propertyId] = image.url;
            return result;
          }, {}));
        } catch {
          if (active) setDiscoveryError("Some property photos could not be loaded.");
        }
      })
      .catch(() => {
        if (active) setDiscoveryError("Property recommendations are temporarily unavailable.");
      });

    return () => {
      active = false;
    };
  }, []);

  const activeRole: UserRole | null = profile?.active_role ?? profile?.primary_role ?? null;
  const workspace = roleWorkspaceInfo(activeRole);

  const savedProperties = useMemo(
    () => discoveryProperties.filter((property) => savedPropertyIds.includes(property.id)),
    [discoveryProperties, savedPropertyIds],
  );
  const recentSearchMatches = useMemo(() => {
    const matches: PublicProperty[] = [];
    const seen = new Set<string>();
    for (const search of recentSearches) {
      for (const property of discoveryProperties) {
        if (
          !seen.has(property.id) &&
          !savedPropertyIds.includes(property.id) &&
          matchesRecentPropertySearch(property, search)
        ) {
          seen.add(property.id);
          matches.push(property);
        }
        if (matches.length >= 8) return matches;
      }
    }
    return matches;
  }, [discoveryProperties, recentSearches, savedPropertyIds]);

  function toggleSavedProperty(id: string) {
    setSavedPropertyIds((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      writeSavedPropertyIds(next);
      return next;
    });
  }

  const roleVerifications = useMemo(() => {
    if (!activeRole) return [];
    return verifications.filter((item) => item.role === activeRole);
  }, [activeRole, verifications]);

  const counts = useMemo(() => {
    return {
      all: properties.length,
      published: properties.filter((item) => propertyTabForStatus(item.status) === "published").length,
      draft: properties.filter((item) => propertyTabForStatus(item.status) === "draft").length,
      inactive: properties.filter((item) => propertyTabForStatus(item.status) === "inactive").length,
    };
  }, [properties]);

  const visibleProperties = useMemo(() => {
    if (activeTab === "all") return properties;
    return properties.filter((item) => propertyTabForStatus(item.status) === activeTab);
  }, [activeTab, properties]);

  const externalOwnersCount = useMemo(() => {
    return ownershipParties.filter((party) => party.user_id === null).length;
  }, [ownershipParties]);

  const activeRepresentatives = useMemo(() => {
    return representatives.filter((rep) => rep.status === "active");
  }, [representatives]);


  return (
    <main className="home sd-page">
      <SiteHeader />

      {loading ? (
        <section className="section-inner ws-state" aria-live="polite">
          <h1>Loading your workspace…</h1>
          <p>Checking your active role and account records.</p>
        </section>
      ) : signedOut ? (
        <section className="section-inner ws-state">
          <p className="eyebrow">TRUESTAY WORKSPACE</p>
          <h1>Sign in to open your role workspace.</h1>
          <p>
            Tenants, agents, landlords and artisans each get role-specific tools and permissions
            enforced on the backend.
          </p>
          <div className="ws-actions">
            <Link className="btn btn-primary" href="/login?next=/dashboard">
              Sign in
              <ArrowRightIcon width={16} height={16} />
            </Link>
            <Link className="btn btn-secondary" href="/signup">
              Create account
            </Link>
          </div>
        </section>
      ) : error ? (
        <section className="section-inner ws-state" role="alert">
          <h1>We couldn’t load your workspace</h1>
          <p>{error}</p>
          <div className="ws-actions">
            <button type="button" className="btn btn-primary" onClick={() => void loadWorkspace()}>
              Try again
            </button>
            <Link className="btn btn-secondary" href="/account">
              Open account settings
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="ws-hero" aria-labelledby="workspace-title">
            <div className="section-inner ws-hero-inner">
              <div className="ws-hero-copy">
                <div className="ws-role-row">
                  <span className="ws-role-chip">{roleDisplayName(activeRole)}</span>
                </div>
                <p className="eyebrow">{workspace.eyebrow}</p>
                <h1 id="workspace-title">{workspace.headline}</h1>
                <p>{workspace.summary}</p>

                <div className="ws-actions">
                  <Link className="btn btn-primary" href={workspace.primaryCtaHref}>
                    {workspace.primaryCtaLabel}
                    <ArrowRightIcon width={16} height={16} />
                  </Link>
                </div>
              </div>

              {(activeRole === "landlord" || activeRole === "admin") && (
                <div className="ws-hero-media">
                  <IntroVideo
                    src="/media/property-poster-post-free.webm"
                    className="ws-hero-video"
                  />
                </div>
              )}
            </div>
          </section>

          {(activeRole === "agent" || activeRole === "landlord") && authUserId && authClient ? (
            <div className="section-inner ws-main">
              <AgentWorkspace client={authClient} userId={authUserId} properties={properties} workspaceRole={activeRole} />
            </div>
          ) : (
          <div className="section-inner ws-main">
            {activeRole === "tenant" && authUserId && authClient && <TenantInspections client={authClient} userId={authUserId} />}
            <section className="ws-section ws-discovery-feed" aria-labelledby="ws-discovery-title">
              <div className="ws-section-head">
                <div>
                  <p className="eyebrow">YOUR PROPERTY FEED</p>
                  <h2 id="ws-discovery-title">Saved homes &amp; recent matches</h2>
                </div>
                <Link className="ws-cap-link" href="/properties">Explore properties <ArrowRightIcon width={14} height={14} /></Link>
              </div>

              <div className="ws-discovery-group">
                <div className="ws-discovery-group-head"><h3>Saved properties</h3></div>
                {savedProperties.length ? (
                  <div className="hp-property-carousel" role="group" aria-label="Saved properties">
                    {savedProperties.map((property) => (
                      <HomePropertyCard
                        key={property.id}
                        property={property}
                        imageUrl={discoveryImages[property.id]}
                        saved={savedPropertyIds.includes(property.id)}
                        onToggleSave={toggleSavedProperty}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="ws-discovery-empty">Save a property while browsing to keep it here.</p>
                )}
              </div>

              <div className="ws-discovery-group">
                <div className="ws-discovery-group-head"><h3>Matches from recent searches</h3></div>
                {recentSearches.length > 0 && (
                  <div className="ws-discovery-searches">
                    {recentSearches.slice(0, 3).map((search) => (
                      <Link className="ws-discovery-search-link" href={search.href} key={`${search.href}-${search.savedAt}`}>
                        {describeRecentPropertySearch(search)}
                      </Link>
                    ))}
                  </div>
                )}
                {recentSearchMatches.length ? (
                  <div className="hp-property-carousel" role="group" aria-label="Recent search property matches">
                    {recentSearchMatches.map((property) => (
                      <HomePropertyCard
                        key={property.id}
                        property={property}
                        imageUrl={discoveryImages[property.id]}
                        saved={savedPropertyIds.includes(property.id)}
                        onToggleSave={toggleSavedProperty}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="ws-discovery-empty">Your property search matches will appear here after you search.</p>
                )}
                {discoveryError && <p className="ws-discovery-empty" role="status">{discoveryError}</p>}
              </div>
            </section>

            {activeRole === "agent" || activeRole === "landlord" || activeRole === "admin" ? (
              <>
                <section className="ws-stats" aria-label="Workspace summary">
                  <div className="ws-stat">
                    <span>{activeRole === "landlord" ? "Properties & units" : "Managed listings"}</span>
                    <strong>{properties.length}</strong>
                  </div>
                  <div className="ws-stat">
                    <span>Published</span>
                    <strong>{counts.published}</strong>
                  </div>
                  <div className="ws-stat">
                    <span>Draft / in review</span>
                    <strong>{counts.draft}</strong>
                  </div>
                  <div className="ws-stat">
                    <span>
                      {activeRole === "landlord"
                        ? "Active representatives"
                        : "Unregistered landlords"}
                    </span>
                    <strong>
                      {activeRole === "landlord"
                        ? activeRepresentatives.length
                        : externalOwnersCount}
                    </strong>
                  </div>
                </section>

                <section className="ws-section" id="my-listings" aria-labelledby="ws-listings-title">
                  <div className="ws-section-head">
                    <div>
                      <p className="eyebrow">
                        {activeRole === "landlord" ? "PORTFOLIO RECORDS" : "AGENT LISTINGS"}
                      </p>
                      <h2 id="ws-listings-title">
                        {activeRole === "landlord" ? "My Properties & Units" : "Managed Listings"}
                      </h2>
                    </div>
                    <Link className="btn btn-primary btn-sm" href="/list-property">
                      <PlusIcon width={15} height={15} />
                      {activeRole === "landlord" ? "Add unit" : "New listing"}
                    </Link>
                  </div>

                  <div className="sd-tabs" role="tablist" aria-label="Property status filter">
                    {(["all", "published", "draft", "inactive"] as const).map((tab) => {
                      const selected = activeTab === tab;
                      const label =
                        tab === "all"
                          ? "All"
                          : tab === "published"
                            ? "Published"
                            : tab === "draft"
                              ? "Draft / review"
                              : "Inactive";
                      return (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          className="sd-tab"
                          onClick={() => setActiveTab(tab)}
                        >
                          {label}
                          <span className="sd-tab-count">{counts[tab]}</span>
                        </button>
                      );
                    })}
                  </div>

                  {visibleProperties.length > 0 ? (
                    <div className="ws-prop-grid">
                      {visibleProperties.map((property) => (
                        <article className="ws-prop-card" key={property.id}>
                          <div className="ws-prop-head">
                            <span className="ws-pill ws-pill-muted">
                              {propertyStatusLabel(property.status)}
                            </span>
                            <span className="ws-prop-rel">{property.relationship}</span>
                          </div>
                          <p className="ws-prop-loc">
                            <MapPinIcon width={13} height={13} />
                            {[property.area, property.city, property.state]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                          <h3>{property.title}</h3>
                          <p className="ws-prop-price">
                            {formatMinorPrice(Number(property.price_minor), property.currency)}
                            <span> / {property.purpose === "rent" ? "rent" : "sale"}</span>
                          </p>
                          <p className="ws-prop-meta">
                            {property.property_type.replaceAll("_", " ")}
                            {property.bedrooms !== null ? ` · ${property.bedrooms} bed` : ""}
                            {property.bathrooms !== null ? ` · ${property.bathrooms} bath` : ""}
                          </p>
                          {property.status === "published" && (
                            <Link className="ws-cap-link" href={`/properties/${property.slug}`}>
                              View public listing
                              <ArrowRightIcon width={14} height={14} />
                            </Link>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="sd-empty">
                      <strong>
                        {activeTab === "all"
                          ? activeRole === "landlord"
                            ? "No properties or units recorded yet"
                            : "No managed listings yet"
                          : `No ${activeTab} listings`}
                      </strong>
                      <p>
                        {activeRole === "agent"
                          ? "When you submit a listing (for landlords with or without a TrueStay account), it will appear here."
                          : "Properties linked to your ownership parties or created under your account will appear here."}
                      </p>
                      <Link className="btn btn-primary btn-sm" href="/list-property">
                        {activeRole === "landlord" ? "Add your first unit" : "Start a listing"}
                        <ArrowRightIcon width={15} height={15} />
                      </Link>
                    </div>
                  )}
                </section>

                {activeRole === "landlord" && (
                  <section className="ws-section" aria-labelledby="ws-reps-title">
                    <div className="ws-section-head">
                      <div>
                        <p className="eyebrow">DELEGATION &amp; ACCESS</p>
                        <h2 id="ws-reps-title">Authorized Agents &amp; Representatives</h2>
                        <p>
                          People authorized to advertise or manage properties on your behalf.
                        </p>
                      </div>
                    </div>
                    {representatives.length > 0 ? (
                      <div className="ws-list">
                        {representatives.map((rep) => (
                          <div className="ws-list-row" key={rep.id}>
                            <div>
                              <strong>{rep.representative_role.replaceAll("_", " ")}</strong>
                              <p>Property ref: {rep.property_id.slice(0, 8)}…</p>
                            </div>
                            <span
                              className={
                                rep.status === "active"
                                  ? "ws-pill ws-pill-live"
                                  : "ws-pill ws-pill-muted"
                              }
                            >
                              {rep.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="ws-note-card">
                        <InfoIcon width={16} height={16} />
                        <p>No authorized representatives are linked to your properties yet.</p>
                      </div>
                    )}
                  </section>
                )}
              </>
            ) : null}

            <section className="ws-section" aria-labelledby="ws-verification-title">
              <div className="ws-section-head">
                <div>
                  <p className="eyebrow">TRUST &amp; VERIFICATION</p>
                  <h2 id="ws-verification-title">Verification status for {roleDisplayName(activeRole)}</h2>
                </div>
              </div>
              {roleVerifications.length > 0 ? (
                <div className="ws-list">
                  {roleVerifications.map((record) => (
                    <div
                      className="ws-list-row"
                      key={`${record.role}-${record.verification_type}`}
                    >
                      <div className="ws-list-row-lead">
                        <CheckShieldIcon width={18} height={18} />
                        <div>
                          <strong>
                            {record.verification_type === "agent"
                              ? "Agent verification"
                              : "Identity verification"}
                          </strong>
                          <p>
                            {record.verification_type === "agent"
                              ? "One-time ₦1,500 verification fee applies when the provider is connected."
                              : "Tracks your personal identity status independently of property ownership."}
                          </p>
                        </div>
                      </div>
                      <span className={verificationBadgeClass(record.status)}>
                        {verificationText(record.status)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="ws-note-card">
                  <InfoIcon width={16} height={16} />
                  <p>No verification record has been created for this role yet.</p>
                </div>
              )}
            </section>
          </div>
          )}
        </>
      )}

      <SiteFooter />
    </main>
  );
}
