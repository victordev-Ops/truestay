import { useCallback, useEffect, useMemo, useState } from "react";
import {
  describeAuthError,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  listManagedPropertiesForUser,
  listOwnRoleVerifications,
  type ManagedPropertyItem,
  type OwnershipPartySummary,
  type ProfileSummary,
  type PublicProperty,
  type RepresentativeSummary,
  type RoleVerificationSummary,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  describeRecentPropertySearch,
  matchesRecentPropertySearch,
  readRecentPropertySearches,
  readSavedPropertyIds,
  roleDisplayName,
  roleWorkspaceInfo,
  writeSavedPropertyIds,
  type RecentPropertySearch,
  type UserRole,
  type VerificationStatus,
} from "@truestay/types";
import {
  ArrowRightIcon,
  CheckShieldIcon,
  InfoIcon,
  MapPinIcon,
  PlusIcon,
} from "./icons";
import { HomePropertyCard } from "./PropertyCards";
import { useDiscoveryFeed, type NavigationHandler } from "./discovery-feed";
import { AgentCRM } from "./AgentCRM";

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

export function DashboardView({
  client,
  onNavigate,
}: {
  client: TrueStaySupabaseClient | null;
  onNavigate: NavigationHandler;
}) {
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [verifications, setVerifications] = useState<RoleVerificationSummary[]>([]);
  const [properties, setProperties] = useState<ManagedPropertyItem[]>([]);
  const [ownershipParties, setOwnershipParties] = useState<OwnershipPartySummary[]>([]);
  const [representatives, setRepresentatives] = useState<RepresentativeSummary[]>([]);
  const [activeTab, setActiveTab] = useState<PropertyTab>("all");
  const [savedPropertyIds, setSavedPropertyIds] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<RecentPropertySearch[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const { properties: discoveryProperties, propertyImages: discoveryImages, mediaError: discoveryError } =
    useDiscoveryFeed(client, 24, "Some property photos could not be loaded.");

  useEffect(() => {
    setSavedPropertyIds(readSavedPropertyIds());
    setRecentSearches(readRecentPropertySearches());
  }, []);

  useEffect(() => {
    if (!client) {
      setError("Workspace features are not available in this environment yet.");
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError("");
    setSignedOut(false);

    (async () => {
      try {
        const { data: userData, error: userError } = await client.auth.getUser();
        if (!active) return;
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
          setAuthUserId(null);
          return;
        }

        setAuthUserId(authUser.id);

        const [profileRow, verificationRows] = await Promise.all([
          getOrRecoverProfileSummary(client, authUser.id),
          listOwnRoleVerifications(client, authUser.id),
        ]);
        if (!active) return;

        setProfile(profileRow);
        setVerifications(verificationRows);

        const effectiveRole = profileRow.active_role ?? profileRow.primary_role ?? null;
        if (effectiveRole === "agent" || effectiveRole === "landlord" || effectiveRole === "admin") {
          const managed = await listManagedPropertiesForUser(client, authUser.id);
          if (!active) return;
          setProperties(managed.properties);
          setOwnershipParties(managed.ownershipParties);
          setRepresentatives(managed.representatives);
        } else {
          setProperties([]);
          setOwnershipParties([]);
          setRepresentatives([]);
        }
      } catch (loadError) {
        if (active) {
          setError(
            describeAuthError(
              loadError,
              "We couldn’t load your workspace right now. Please try again.",
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [client, reloadKey]);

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

  const counts = useMemo(
    () => ({
      all: properties.length,
      published: properties.filter((item) => propertyTabForStatus(item.status) === "published").length,
      draft: properties.filter((item) => propertyTabForStatus(item.status) === "draft").length,
      inactive: properties.filter((item) => propertyTabForStatus(item.status) === "inactive").length,
    }),
    [properties],
  );

  const visibleProperties = useMemo(() => {
    if (activeTab === "all") return properties;
    return properties.filter((item) => propertyTabForStatus(item.status) === activeTab);
  }, [activeTab, properties]);

  const externalOwnersCount = useMemo(
    () => ownershipParties.filter((party) => party.user_id === null).length,
    [ownershipParties],
  );

  const activeRepresentatives = useMemo(
    () => representatives.filter((rep) => rep.status === "active"),
    [representatives],
  );

  const retry = useCallback(() => setReloadKey((value) => value + 1), []);

  if (loading) {
    return (
      <section className="section-inner ws-state" aria-live="polite">
        <h1>Loading your workspace…</h1>
        <p>Checking your active role and account records.</p>
      </section>
    );
  }

  if (signedOut) {
    return (
      <section className="section-inner ws-state">
        <p className="eyebrow">TRUESTAY WORKSPACE</p>
        <h1>Sign in to open your role workspace.</h1>
        <p>
          Tenants, agents, landlords and artisans each get role-specific tools and permissions
          enforced on the backend.
        </p>
        <div className="ws-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ view: "login" })}
          >
            Sign in
            <ArrowRightIcon width={16} height={16} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: "signup" })}
          >
            Create account
          </button>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="section-inner ws-state" role="alert">
        <h1>We couldn’t load your workspace</h1>
        <p>{error}</p>
        <div className="ws-actions">
          <button type="button" className="btn btn-primary" onClick={retry}>
            Try again
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: "account" })}
          >
            Open account settings
          </button>
        </div>
      </section>
    );
  }

  const workspaceHref =
    workspace.primaryCtaHref === "/list-property"
      ? ({ view: "listing" } as const)
      : workspace.primaryCtaHref === "/services"
        ? ({ view: "services" } as const)
        : workspace.primaryCtaHref === "/account"
          ? ({ view: "account" } as const)
          : ({ view: "properties" } as const);

  return (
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
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate(workspaceHref)}
              >
                {workspace.primaryCtaLabel}
                <ArrowRightIcon width={16} height={16} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="section-inner ws-main">
        <section className="ws-section ws-discovery-feed" aria-labelledby="ws-discovery-title">
          <div className="ws-section-head">
            <div>
              <p className="eyebrow">YOUR PROPERTY FEED</p>
              <h2 id="ws-discovery-title">Saved homes &amp; recent matches</h2>
            </div>
            <button
              type="button"
              className="ws-cap-link"
              onClick={() => onNavigate({ view: "properties" })}
            >
              Explore properties <ArrowRightIcon width={14} height={14} />
            </button>
          </div>

          <div className="ws-discovery-group">
            <div className="ws-discovery-group-head">
              <h3>Saved properties</h3>
            </div>
            {savedProperties.length ? (
              <div
                className="hp-property-carousel"
                role="group"
                aria-label="Saved properties"
              >
                {savedProperties.map((property) => (
                  <HomePropertyCard
                    key={property.id}
                    property={property}
                    imageUrl={discoveryImages[property.id]}
                    saved={savedPropertyIds.includes(property.id)}
                    onToggleSave={toggleSavedProperty}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            ) : (
              <p className="ws-discovery-empty">
                Save a property while browsing to keep it here.
              </p>
            )}
          </div>

          <div className="ws-discovery-group">
            <div className="ws-discovery-group-head">
              <h3>Matches from recent searches</h3>
            </div>
            {recentSearches.length > 0 && (
              <div className="ws-discovery-searches">
                {recentSearches.slice(0, 3).map((search) => (
                  <button
                    type="button"
                    className="ws-discovery-search-link"
                    key={`${search.href}-${search.savedAt}`}
                    onClick={() =>
                      onNavigate({
                        view: "properties",
                        params: {
                          query: search.query || undefined,
                          mode: search.mode,
                          propertyType: search.propertyType,
                          bedrooms: search.bedrooms,
                          maxPrice: search.maxPrice || undefined,
                        },
                      })
                    }
                  >
                    {describeRecentPropertySearch(search)}
                  </button>
                ))}
              </div>
            )}
            {recentSearchMatches.length ? (
              <div
                className="hp-property-carousel"
                role="group"
                aria-label="Recent search property matches"
              >
                {recentSearchMatches.map((property) => (
                  <HomePropertyCard
                    key={property.id}
                    property={property}
                    imageUrl={discoveryImages[property.id]}
                    saved={savedPropertyIds.includes(property.id)}
                    onToggleSave={toggleSavedProperty}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            ) : (
              <p className="ws-discovery-empty">
                Your property search matches will appear here after you search.
              </p>
            )}
            {discoveryError && (
              <p className="ws-discovery-empty" role="status">
                {discoveryError}
              </p>
            )}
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
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNavigate({ view: "listing" })}
                >
                  <PlusIcon width={15} height={15} />
                  {activeRole === "landlord" ? "Add unit" : "New listing"}
                </button>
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
                        <button
                          type="button"
                          className="ws-cap-link"
                          onClick={() => onNavigate({ view: "property", slug: property.slug })}
                        >
                          View public listing
                          <ArrowRightIcon width={14} height={14} />
                        </button>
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
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate({ view: "listing" })}
                  >
                    {activeRole === "landlord" ? "Add your first unit" : "Start a listing"}
                    <ArrowRightIcon width={15} height={15} />
                  </button>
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
              <h2 id="ws-verification-title">
                Verification status for {roleDisplayName(activeRole)}
              </h2>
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

        {activeRole === "agent" && authUserId && (
          <section className="ws-section">
            <div className="ws-section-head">
              <div>
                <p className="eyebrow">LOCAL DEVICE PREVIEW</p>
                <h2>Leads &amp; inspections</h2>
                <p>
                  A local preview of agent client tracking and inspection bookings. This data stays
                  on this device until the approved backend modules are connected.
                </p>
              </div>
            </div>
            <AgentCRM key={authUserId} storageKey={`truestay.mobile.agent-crm.v1.${authUserId}`} />
          </section>
        )}
      </div>
    </>
  );
}
