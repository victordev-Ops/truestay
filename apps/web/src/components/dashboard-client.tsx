"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  activateSelfServiceRole,
  describeAuthError,
  describeRoleManagementError,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  listGrantedRoles,
  listManagedPropertiesForUser,
  listOwnRoleVerifications,
  type ManagedPropertyItem,
  type OwnershipPartySummary,
  type ProfileSummary,
  type RepresentativeSummary,
  type RoleVerificationSummary,
} from "@truestay/data-access";
import {
  getRoleCapabilities,
  isSelfServiceRole,
  roleDisplayName,
  roleWorkspaceInfo,
  type RoleCapability,
  type SelfServiceRole,
  type UserRole,
  type VerificationStatus,
} from "@truestay/types";
import { notifyProfileUpdated } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  AlertIcon,
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  CheckShieldIcon,
  HomeIcon,
  InfoIcon,
  KeyIcon,
  MapPinIcon,
  PlusIcon,
  ReceiptIcon,
  ShieldIcon,
  UsersIcon,
  WrenchIcon,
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

function CapabilityIcon({ id }: { id: RoleCapability["id"] }) {
  switch (id) {
    case "discover_properties":
      return <HomeIcon width={18} height={18} />;
    case "book_inspections":
    case "manage_inspection_requests":
      return <CalendarIcon width={18} height={18} />;
    case "pay_bills":
    case "manage_rent_and_payments":
      return <ReceiptIcon width={18} height={18} />;
    case "create_listing":
      return <PlusIcon width={18} height={18} />;
    case "manage_listings":
    case "manage_owned_properties":
      return <BuildingIcon width={18} height={18} />;
    case "authorize_agents":
    case "manage_tenants_and_leases":
      return <UsersIcon width={18} height={18} />;
    case "manage_artisan_services":
    case "receive_service_requests":
      return <WrenchIcon width={18} height={18} />;
    case "admin_moderation":
      return <ShieldIcon width={18} height={18} />;
    default:
      return <KeyIcon width={18} height={18} />;
  }
}

export function DashboardClient() {
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [grantedRoles, setGrantedRoles] = useState<UserRole[]>([]);
  const [verifications, setVerifications] = useState<RoleVerificationSummary[]>([]);
  const [properties, setProperties] = useState<ManagedPropertyItem[]>([]);
  const [ownershipParties, setOwnershipParties] = useState<OwnershipPartySummary[]>([]);
  const [representatives, setRepresentatives] = useState<RepresentativeSummary[]>([]);
  const [activeTab, setActiveTab] = useState<PropertyTab>("all");
  const [switchingRole, setSwitchingRole] = useState<SelfServiceRole | null>(null);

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
        setUserId(null);
        setProfile(null);
        return;
      }

      setUserId(authUser.id);
      const [profileRow, roles, verificationRows] = await Promise.all([
        getOrRecoverProfileSummary(client, authUser.id),
        listGrantedRoles(client, authUser.id),
        listOwnRoleVerifications(client, authUser.id),
      ]);

      setProfile(profileRow);
      setGrantedRoles(roles);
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

  const activeRole: UserRole | null = profile?.active_role ?? profile?.primary_role ?? null;
  const workspace = roleWorkspaceInfo(activeRole);
  const capabilities = getRoleCapabilities(activeRole);
  const isAdminAccount = grantedRoles.includes("admin");
  const switchableRoles = grantedRoles.filter(
    (role): role is SelfServiceRole => isSelfServiceRole(role),
  );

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

  async function handleQuickSwitch(role: SelfServiceRole) {
    if (role === activeRole || !userId) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;

    setNotice(null);
    setSwitchingRole(role);
    try {
      await activateSelfServiceRole(client, role, { isGranted: true });
      notifyProfileUpdated();
      await loadWorkspace();
      setNotice({
        kind: "success",
        text: `Switched active role to ${roleDisplayName(role)}. Your workspace and capabilities are now updated.`,
      });
    } catch (switchError) {
      setNotice({
        kind: "error",
        text: describeRoleManagementError(switchError),
      });
    } finally {
      setSwitchingRole(null);
    }
  }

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
                  <span className="ws-role-chip">
                    <CheckIcon width={13} height={13} />
                    Acting as {roleDisplayName(activeRole)}
                  </span>
                  <Link className="ws-switch-link" href="/account/roles">
                    Manage roles
                    <ArrowRightIcon width={14} height={14} />
                  </Link>
                </div>
                <p className="eyebrow">{workspace.eyebrow}</p>
                <h1 id="workspace-title">{workspace.headline}</h1>
                <p>{workspace.summary}</p>

                <div className="ws-actions">
                  <Link className="btn btn-primary" href={workspace.primaryCtaHref}>
                    {workspace.primaryCtaLabel}
                    <ArrowRightIcon width={16} height={16} />
                  </Link>
                  <Link className="btn btn-secondary" href="/account/roles">
                    Switch role
                  </Link>
                </div>
              </div>

              {!isAdminAccount && switchableRoles.length > 1 && (
                <div className="ws-switcher" role="group" aria-label="Quick role switch">
                  <span className="ws-switcher-label">Quick switch</span>
                  <div className="ws-switcher-pills">
                    {switchableRoles.map((role) => {
                      const isCurrent = role === activeRole;
                      return (
                        <button
                          key={role}
                          type="button"
                          className={`ws-switcher-pill ${isCurrent ? "is-active" : ""}`}
                          aria-pressed={isCurrent}
                          disabled={isCurrent || switchingRole !== null}
                          onClick={() => void handleQuickSwitch(role)}
                        >
                          {switchingRole === role ? "Switching…" : roleDisplayName(role)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="section-inner ws-main">
            {notice && (
              <p
                className={`ws-banner ${notice.kind === "error" ? "ws-banner-error" : "ws-banner-success"}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </p>
            )}

            <section className="ws-section" aria-labelledby="ws-capabilities-title">
              <div className="ws-section-head">
                <div>
                  <p className="eyebrow">ACTIVE ROLE CAPABILITIES</p>
                  <h2 id="ws-capabilities-title">
                    What you can do as {roleDisplayName(activeRole)}
                  </h2>
                </div>
              </div>

              <div className="ws-cap-grid">
                {capabilities.map((capability) => (
                  <article className="ws-cap-card" key={capability.id}>
                    <div className="ws-cap-top">
                      <span className="ws-cap-icon" aria-hidden="true">
                        <CapabilityIcon id={capability.id} />
                      </span>
                      <span
                        className={
                          capability.status === "live"
                            ? "ws-pill ws-pill-live"
                            : "ws-pill ws-pill-muted"
                        }
                      >
                        {capability.status === "live" ? "Active" : "Planned"}
                      </span>
                    </div>
                    <h3>{capability.label}</h3>
                    <p>{capability.description}</p>
                    {capability.href && (
                      <Link className="ws-cap-link" href={capability.href}>
                        Open
                        <ArrowRightIcon width={14} height={14} />
                      </Link>
                    )}
                  </article>
                ))}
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
                      <p>
                        Live records loaded from Supabase under your account’s row-level security
                        policies.
                      </p>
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

                <section className="ws-section" aria-labelledby="ws-planned-title">
                  <div className="ws-section-head">
                    <div>
                      <p className="eyebrow">NOT YET LIVE</p>
                      <h2 id="ws-planned-title">
                        {activeRole === "landlord"
                          ? "Tenants, Leases & Rent Collection"
                          : "Inspection Requests & Client Enquiries"}
                      </h2>
                    </div>
                  </div>
                  <div className="ws-note-card ws-note-card-warn">
                    <AlertIcon width={16} height={16} />
                    <p>
                      {activeRole === "landlord"
                        ? "Tenant rosters, lease setup, rent obligations and payment/escrow settlement are not connected to the database yet. No rent is collected or held in escrow in this environment."
                        : "Inspection booking requests, QR check-in validation and messaging are not connected yet. The exact inspection-fee calculation and settlement policy still awaits project-owner approval."}
                    </p>
                  </div>
                </section>
              </>
            ) : activeRole === "tenant" ? (
              <section className="ws-section" aria-labelledby="ws-tenant-switch-title">
                <div className="ws-section-head">
                  <div>
                    <p className="eyebrow">NEED MANAGEMENT TOOLS?</p>
                    <h2 id="ws-tenant-switch-title">Switch role to act as Agent or Landlord</h2>
                    <p>
                      Your backend permissions follow your active role. Switching to Agent or
                      Landlord unlocks property listing and management workspaces on the same
                      account.
                    </p>
                  </div>
                  <Link className="btn btn-primary btn-sm" href="/account/roles">
                    Switch Role
                    <ArrowRightIcon width={15} height={15} />
                  </Link>
                </div>
              </section>
            ) : null}

            <section className="ws-section" aria-labelledby="ws-verification-title">
              <div className="ws-section-head">
                <div>
                  <p className="eyebrow">TRUST &amp; VERIFICATION</p>
                  <h2 id="ws-verification-title">Verification status for {roleDisplayName(activeRole)}</h2>
                  <p>
                    Identity verification and property authorization are separate processes.
                    Activating a role does not automatically verify it.
                  </p>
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
        </>
      )}

      <SiteFooter />
    </main>
  );
}
