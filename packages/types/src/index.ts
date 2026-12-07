// TrueStay shared application types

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

export interface UserProfile {
  id: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  role: UserRole;
  avatarUrl: string | null;
  identityStatus: VerificationStatus;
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
  ownerId: string;
  listedById: string;
  title: string;
  description: string;
  purpose: PropertyPurpose;
  propertyType: PropertyType;
  price: number;
  currency: "NGN";
  bedrooms: number | null;
  bathrooms: number | null;
  toilets: number | null;
  address: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  status: PropertyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyMedia {
  id: string;
  propertyId: string;
  url: string;
  mediaType: "image" | "video";
  position: number;
  createdAt: string;
}

export interface PropertyVerification {
  id: string;
  propertyId: string;
  submittedById: string;
  identityStatus: VerificationStatus;
  authorizationStatus: VerificationStatus;
  reviewedById: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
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
  agentId: string;
  scheduledAt: string;
  inspectionFee: number;
  platformFee: number;
  currency: "NGN";
  status: InspectionStatus;
  qrToken: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PaymentStatus =
  | "pending"
  | "processing"
  | "successful"
  | "failed"
  | "refunded"
  | "disputed";

export type PaymentPurpose =
  | "property_unlock"
  | "inspection"
  | "rent"
  | "verification";

export interface PaymentTransaction {
  id: string;
  userId: string;
  propertyId: string | null;
  inspectionId: string | null;
  purpose: PaymentPurpose;
  amount: number;
  platformFee: number;
  currency: "NGN";
  status: PaymentStatus;
  providerReference: string | null;
  createdAt: string;
  updatedAt: string;
}
