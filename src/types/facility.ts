export type FacilityType =
  | "Referral Hospital"
  | "General Hospital"
  | "Primary Hospital"
  | "Health Center"
  | "Specialized Hospital"
  | "Clinic"
  | string;

export type FacilityStatus = "active" | "inactive" | "pending";

export interface Facility {
  id: string;
  name: string;
  code?: string;
  type?: FacilityType;
  level?: string;
  region?: string;
  zone?: string;
  woreda?: string;
  kebele?: string;
  streetAddress?: string;
  address?: string;
  contactInfo?: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: FacilityStatus;
  activeMentorsCount?: number;
  activeMenteesCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateFacilityInput {
  name: string;
  type: string;
  level?: string;
  region?: string;
  zone?: string;
  woreda?: string;
  kebele?: string;
  streetAddress?: string;
  address?: string;
  contactInfo?: string;
}

export interface UpdateFacilityInput extends Partial<CreateFacilityInput> {}
