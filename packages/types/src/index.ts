// TrueStay shared application types.
// Database row types live in ./database.ts and are generated from the schema.

export type { Database, Json } from "./database.ts";

export type UserRole =
  | "tenant"
  | "agent"
  | "landlord"
  | "artisan"
  | "admin";

/** Roles a user may choose for themselves during onboarding. */
export type SelfServiceRole = Exclude<UserRole, "admin">;

export type HousingIntent = "rent" | "buy";

export interface OnboardingOption {
  /** Stable UI identifier. Never persisted as a role. */
  id: "rent" | "buy" | "landlord" | "agent" | "artisan";
  /** Backend role stored in public.user_roles / profiles.primary_role. */
  role: SelfServiceRole;
  /** Optional account intention used for personalisation only. */
  intent: HousingIntent | null;
  title: string;
  description: string;
  tag: string;
}

/**
 * Shared onboarding contract used by the web and mobile clients.
 * "Rent a home" and "Buy a property" are account intentions for the same
 * tenant capability, not separate backend roles.
 */
export const ONBOARDING_OPTIONS: readonly OnboardingOption[] = [
  {
    id: "rent",
    role: "tenant",
    intent: "rent",
    title: "Rent a home",
    description: "Search rentals, book inspections and manage your tenancy.",
    tag: "Tenant",
  },
  {
    id: "buy",
    role: "tenant",
    intent: "buy",
    title: "Buy a property",
    description: "Discover properties for sale and connect with sellers.",
    tag: "Buyer",
  },
  {
    id: "landlord",
    role: "landlord",
    intent: null,
    title: "I’m a landlord",
    description: "Manage your properties, tenants and rental activity.",
    tag: "Landlord",
  },
  {
    id: "agent",
    role: "agent",
    intent: null,
    title: "I’m a property agent",
    description: "Represent properties, manage inspections and connect with clients.",
    tag: "Agent",
  },
  {
    id: "artisan",
    role: "artisan",
    intent: null,
    title: "I’m an artisan",
    description: "Offer trusted property-related services to customers.",
    tag: "Artisan",
  },
];

export const SELF_SERVICE_ROLES: readonly SelfServiceRole[] = [
  "tenant",
  "agent",
  "landlord",
  "artisan",
];

export function isSelfServiceRole(value: string): value is SelfServiceRole {
  return (SELF_SERVICE_ROLES as readonly string[]).includes(value);
}

export interface SelfServiceRoleInfo {
  role: SelfServiceRole;
  name: string;
  description: string;
  icon: "home" | "users" | "building" | "wrench";
}

/**
 * Shared role metadata for onboarding and Account → Switch Role screens.
 * Admin is intentionally excluded: it is never self-selectable.
 */
export const SELF_SERVICE_ROLE_INFO: Record<SelfServiceRole, SelfServiceRoleInfo> = {
  tenant: {
    role: "tenant",
    name: "Tenant",
    description: "Search rentals, book inspections and manage your tenancy.",
    icon: "home",
  },
  agent: {
    role: "agent",
    name: "Agent",
    description: "Represent properties, manage inspections and connect with clients.",
    icon: "users",
  },
  landlord: {
    role: "landlord",
    name: "Landlord",
    description: "Manage your properties, tenants and rental activity.",
    icon: "building",
  },
  artisan: {
    role: "artisan",
    name: "Artisan",
    description: "Offer trusted property-related services to customers.",
    icon: "wrench",
  },
};

export function roleDisplayName(role: UserRole | null | undefined): string {
  switch (role) {
    case "tenant":
      return "Tenant";
    case "agent":
      return "Agent";
    case "landlord":
      return "Landlord";
    case "artisan":
      return "Artisan";
    case "admin":
      return "Administrator";
    default:
      return "Member";
  }
}

export function selfServiceRoleInfo(
  role: SelfServiceRole,
): SelfServiceRoleInfo {
  return SELF_SERVICE_ROLE_INFO[role];
}

export type RoleAction =
  | "discover_properties"
  | "book_inspections"
  | "pay_bills"
  | "create_listing"
  | "manage_listings"
  | "manage_inspection_requests"
  | "manage_owned_properties"
  | "authorize_agents"
  | "manage_tenants_and_leases"
  | "manage_rent_and_payments"
  | "manage_artisan_services"
  | "receive_service_requests"
  | "admin_moderation";

export type RoleCapabilityStatus = "live" | "planned";

export interface RoleCapability {
  id: RoleAction;
  label: string;
  description: string;
  status: RoleCapabilityStatus;
  href?: string;
}

export interface RoleWorkspaceInfo {
  role: UserRole;
  label: string;
  eyebrow: string;
  headline: string;
  summary: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  canManageProperties: boolean;
  capabilities: readonly RoleCapability[];
}

export const ROLE_WORKSPACES: Record<UserRole, RoleWorkspaceInfo> = {
  tenant: {
    role: "tenant",
    label: "Tenant",
    eyebrow: "TENANT HUB",
    headline: "Find verified homes and manage your tenancy.",
    summary:
      "Search rentals and sales, save properties, and request inspections. Switch to Agent or Landlord anytime to list and manage properties.",
    primaryCtaLabel: "Browse properties",
    primaryCtaHref: "/properties",
    canManageProperties: false,
    capabilities: [
      {
        id: "discover_properties",
        label: "Discover homes & rentals",
        description: "Browse and filter published residential, commercial and land listings.",
        status: "live",
        href: "/properties",
      },
      {
        id: "book_inspections",
        label: "Inspection bookings & QR check-in",
        description: "Request inspection times, agree schedules, verify QR and GPS attendance, and settle eligible inspection payments through EscrowPay after both parties confirm.",
        status: "live",
      },
      {
        id: "pay_bills",
        label: "Rent & bill payments",
        description: "Payment and escrow providers are not connected yet.",
        status: "planned",
        href: "/bills",
      },
    ],
  },
  agent: {
    role: "agent",
    label: "Agent",
    eyebrow: "AGENT WORKSPACE",
    headline: "List properties, manage clients and track inspections.",
    summary:
      "Submit listings even when the landlord has no TrueStay account. Identity verification and property authorization are tracked separately.",
    primaryCtaLabel: "List a property",
    primaryCtaHref: "/list-property",
    canManageProperties: true,
    capabilities: [
      {
        id: "create_listing",
        label: "Create property listings",
        description: "Start a listing draft for landlords with or without a TrueStay account.",
        status: "live",
        href: "/list-property",
      },
      {
        id: "manage_listings",
        label: "Manage assigned listings",
        description: "View properties you created or are authorized to represent.",
        status: "live",
        href: "/dashboard",
      },
      {
        id: "manage_inspection_requests",
        label: "Inspection requests & QR scan",
        description: "Set inspection fees, respond to tenant requests, verify check-in and confirm attendance. Live payment settlement remains disabled pending provider approval.",
        status: "live",
      },
    ],
  },
  landlord: {
    role: "landlord",
    label: "Landlord",
    eyebrow: "LANDLORD WORKSPACE",
    headline: "Manage your properties, agents and rental operations.",
    summary:
      "Track owned units and authorized representatives now. Tenant leases and rent collection will connect once the backend modules and payment provider are approved.",
    primaryCtaLabel: "Add property or unit",
    primaryCtaHref: "/list-property",
    canManageProperties: true,
    capabilities: [
      {
        id: "manage_owned_properties",
        label: "Properties & units",
        description: "Manage property records linked to your ownership parties.",
        status: "live",
        href: "/dashboard",
      },
      {
        id: "authorize_agents",
        label: "Authorized agents",
        description: "Review active and pending representatives assigned to your properties.",
        status: "live",
        href: "/dashboard",
      },
      {
        id: "manage_tenants_and_leases",
        label: "Tenants & leases",
        description: "Tenant rosters, lease agreements and announcements are not live yet.",
        status: "planned",
      },
      {
        id: "manage_rent_and_payments",
        label: "Rent & bill management",
        description: "Rent collection and payment tracking require an approved payment/escrow provider.",
        status: "planned",
        href: "/bills",
      },
    ],
  },
  artisan: {
    role: "artisan",
    label: "Artisan",
    eyebrow: "ARTISAN WORKSPACE",
    headline: "Manage your services and verification status.",
    summary:
      "Artisan eligibility is reviewed separately from identity verification. Service requests and payouts will activate once the marketplace backend is connected.",
    primaryCtaLabel: "View service categories",
    primaryCtaHref: "/services",
    canManageProperties: false,
    capabilities: [
      {
        id: "manage_artisan_services",
        label: "Service profile & categories",
        description: "Service catalog preview is live; profile publishing is pending backend tables.",
        status: "planned",
        href: "/services",
      },
      {
        id: "receive_service_requests",
        label: "Job requests & payouts",
        description: "Client service requests and verified payouts are not live yet.",
        status: "planned",
      },
    ],
  },
  admin: {
    role: "admin",
    label: "Administrator",
    eyebrow: "ADMINISTRATION",
    headline: "Protected administrator access.",
    summary:
      "Administrative moderation, verification review and audit controls are enforced server-side. Self-service role switching is disabled for admin accounts.",
    primaryCtaLabel: "Open account",
    primaryCtaHref: "/account",
    canManageProperties: true,
    capabilities: [
      {
        id: "admin_moderation",
        label: "Moderation & verification review",
        description: "Server-side admin RPCs are protected by role checks and audited.",
        status: "live",
      },
    ],
  },
};

export function roleWorkspaceInfo(
  role: UserRole | null | undefined,
): RoleWorkspaceInfo {
  return ROLE_WORKSPACES[role ?? "tenant"];
}

export function getRoleCapabilities(
  role: UserRole | null | undefined,
): readonly RoleCapability[] {
  return roleWorkspaceInfo(role).capabilities;
}

export function roleCanManageProperties(
  role: UserRole | null | undefined,
): boolean {
  return role === "agent" || role === "landlord" || role === "admin";
}

export function canPerformRoleAction(
  role: UserRole | null | undefined,
  action: RoleAction,
): boolean {
  if (!role) return action === "discover_properties";
  if (role === "admin") return true;
  return ROLE_WORKSPACES[role].capabilities.some(
    (capability) => capability.id === action,
  );
}

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;

/** Trim, remove a leading @, and lowercase before validation. */
export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export type UsernameValidation =
  | { ok: true; username: string }
  | { ok: false; message: string };

/**
 * Shared username validation. Matches the public.profiles check constraint:
 * lowercase, 3–20 characters, starts with a letter, letters/numbers/underscores.
 */
export function validateUsername(value: string): UsernameValidation {
  const username = normalizeUsername(value);
  if (!username) {
    return { ok: false, message: "Enter a username." };
  }
  if (
    username.length < USERNAME_MIN_LENGTH ||
    username.length > USERNAME_MAX_LENGTH
  ) {
    return {
      ok: false,
      message: `Username must be ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} characters.`,
    };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      message:
        "Use lowercase letters, numbers and underscores, starting with a letter.",
    };
  }
  return { ok: true, username };
}

export * from "./contact.ts";
export * from "./listing-flow.ts";
export * from "./property-discovery.ts";
export * from "./property-options.ts";
export * from "./service-catalog-copy.ts";

export type VerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";

export type VerificationType = "identity" | "agent";

export interface UserProfile {
  id: string;
  fullName: string;
  username: string | null;
  avatarPath: string | null;
  activeRole: UserRole | null;
  roles: UserRole[];
  createdAt: string;
  updatedAt: string;
}

export interface ProfilePrivate {
  userId: string;
  phoneNumber: string | null;
  contactEmail: string | null;
}

export type OwnershipPartyType = "individual" | "organisation";

export interface OwnershipParty {
  id: string;
  userId: string | null;
  partyType: OwnershipPartyType;
  displayName: string;
  legalName: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PropertyPurpose = "rent" | "sale";

export type PropertyType =
  | "apartment"
  | "house"
  | "duplex"
  | "bungalow"
  | "land"
  | "commercial"
  | "other";

export type PropertyStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "rented"
  | "sold"
  | "rejected"
  | "archived";

export interface Property {
  id: string;
  slug: string;
  createdByUserId: string;
  ownerPartyId: string;
  title: string;
  description: string;
  purpose: PropertyPurpose;
  propertyType: PropertyType;
  priceMinor: number;
  currency: string;
  bedrooms: number | null;
  bathrooms: number | null;
  toilets: number | null;
  state: string;
  city: string;
  area: string | null;
  status: PropertyStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyPrivateDetails {
  propertyId: string;
  exactAddress: string;
  latitude: number | null;
  longitude: number | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  accessNotes: string | null;
}

export type RepresentativeRole =
  | "agent"
  | "manager"
  | "landlord_representative"
  | "other";

export type RepresentativeStatus = "pending" | "active" | "revoked";

export interface PropertyRepresentative {
  id: string;
  propertyId: string;
  userId: string;
  representativeRole: RepresentativeRole;
  status: RepresentativeStatus;
  authorizedByPartyId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export type AuthorizationMethod =
  | "landlord_authorization"
  | "ownership_document"
  | "management_agreement"
  | "other";

export type AuthorizationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";

export interface PropertyAuthorization {
  id: string;
  propertyId: string;
  ownershipPartyId: string;
  representativeUserId: string | null;
  method: AuthorizationMethod;
  status: AuthorizationStatus;
  submittedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MediaType = "image" | "video";
export type MediaStatus = "pending" | "approved" | "rejected";

export interface PropertyMedia {
  id: string;
  propertyId: string;
  storagePath: string;
  mediaType: MediaType;
  mimeType: string;
  width: number | null;
  height: number | null;
  position: number;
  altText: string | null;
  status: MediaStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Amenity {
  id: string;
  slug: string;
  name: string;
  category: string | null;
}

export interface IdentityVerification {
  id: string;
  userId: string;
  verificationType: VerificationType;
  status: VerificationStatus;
  provider: string | null;
  providerReference: string | null;
  submittedAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InspectionStatus =
  | "pending_payment"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "expired"
  | "disputed"
  | "refunded";

export interface Inspection {
  id: string;
  propertyId: string;
  tenantId: string;
  assignedRepresentativeUserId: string | null;
  scheduledAt: string;
  inspectionFeeMinor: number;
  platformFeeMinor: number;
  totalMinor: number;
  currency: string;
  status: InspectionStatus;
  qrTokenHash: string | null;
  qrExpiresAt: string | null;
  qrUsedAt: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PaymentStatus =
  | "initiated"
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "partially_refunded"
  | "disputed"
  | "cancelled";

export type PaymentPurpose =
  | "property_unlock"
  | "inspection"
  | "agent_verification"
  | "rent"
  | "bill"
  | "artisan_service";

export interface PaymentTransaction {
  id: string;
  userId: string;
  propertyId: string | null;
  inspectionId: string | null;
  purpose: PaymentPurpose;
  amountMinor: number;
  platformFeeMinor: number;
  providerFeeMinor: number;
  currency: string;
  status: PaymentStatus;
  provider: string | null;
  providerReference: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
}
export * from "./workspace.ts";
export * from "./property-fees.ts";

export {
  TRUESTAY_INSPECTION_PLATFORM_FEE_MINOR,
  inspectionTotalMinor,
  isInspectionQrEligible,
  isInspectionSettlementReviewReady,
} from "./inspection-workflow.ts";
export type { InspectionPaymentState, InspectionWorkflowState } from "./inspection-workflow.ts";
export * from "./inspection-status.ts";

export * from "./location.ts";
export * from "./inspection-time.ts";
