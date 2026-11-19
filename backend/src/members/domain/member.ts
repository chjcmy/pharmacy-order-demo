import type { PharmacyCoordinates } from "./pharmacy-coordinates";

export type AccountType = "pharmacy" | "company" | "admin";

export type Member = {
  id: string;
  email: string;
  createdAt: Date;
} & (
  | { accountType: "pharmacy"; pharmacyName: string; pharmacyAddress: string | null; pharmacyCoordinates: PharmacyCoordinates | null }
  | { accountType: "company"; companyId: string; companyName: string }
  | { accountType: "admin" }
);

export const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
