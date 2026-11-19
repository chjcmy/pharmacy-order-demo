import type { PharmacyCoordinates } from "../domain/pharmacy-coordinates";
import type { AccountType, Member } from "../domain/member";

export const MEMBER_STORE = Symbol("MEMBER_STORE");

export interface MemberStore {
  create(id: string, email: string, pharmacyName: string, pharmacyAddress: string, passwordHash: string, documentKey?: string, coordinates?: PharmacyCoordinates | null): Promise<Member | undefined>;
  hasBusinessDocument(documentKey: string): Promise<boolean>;
  credentials(email: string, accountType: AccountType): Promise<{ id: string; passwordHash: string } | undefined>;
  createSession(memberId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findBySession(tokenHash: string): Promise<Member | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
}
