import type { BusinessRegistration } from "../../domain/business-registration";
import type { Member } from "../../domain/member";
import type { PharmacyCoordinates } from "../../domain/pharmacy-coordinates";

export type MemberResponseDto = Member;

export type MemberSessionResponseDto = {
  token: string;
  expiresAt: Date;
};

export type PharmacySearchResponseDto = {
  id: string;
  name: string;
  address: string;
  coordinates: PharmacyCoordinates | null;
}[];

export type BusinessDocumentResponseDto = Partial<BusinessRegistration>;
