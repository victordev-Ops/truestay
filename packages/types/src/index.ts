// TrueStay shared application types.
// Database row types live in ./database.ts and are generated from the schema.

export type { Database, Json } from "./database";

export type UserRole =
  | "tenant"
  | "agent"
  | "landlord"
  | "artisan"
  | "admin";

export type VerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";

export type VerificationType = "identity" | "agent";

export interface UserProfile {
  id: string;
  fullName: string;
  avatarPath: string | null;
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
