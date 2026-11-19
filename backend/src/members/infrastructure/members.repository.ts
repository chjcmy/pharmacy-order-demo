import type { PharmacyCoordinates } from "../domain/pharmacy-coordinates";
import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { POSTGRES_POOL } from "../../database/postgres-pool";

import type { AccountType, Member } from "../domain/member";
import type { MemberStore } from "../application/member-store";

@Injectable()
export class MembersRepository implements MemberStore {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  async create(id: string, email: string, pharmacyName: string, pharmacyAddress: string, passwordHash: string, documentKey?: string, coordinates?: PharmacyCoordinates | null) {
    const { rows } = await this.pool.query<Member>(
      `INSERT INTO members (id, email, pharmacy_name, pharmacy_address, password_hash, business_document_key, pharmacy_latitude, pharmacy_longitude)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email, 'pharmacy' AS "accountType", pharmacy_name AS "pharmacyName",
                 pharmacy_address AS "pharmacyAddress", created_at AS "createdAt",
                 CASE WHEN pharmacy_latitude IS NOT NULL THEN
                   jsonb_build_object('latitude', pharmacy_latitude, 'longitude', pharmacy_longitude)
                 END AS "pharmacyCoordinates"`,
      [id, email, pharmacyName, pharmacyAddress, passwordHash, documentKey ?? null, coordinates?.latitude ?? null, coordinates?.longitude ?? null],
    );
    return rows[0];
  }

  async hasBusinessDocument(documentKey: string) {
    const { rowCount } = await this.pool.query("SELECT 1 FROM members WHERE business_document_key = $1", [documentKey]);
    return rowCount === 1;
  }

  async credentials(email: string, accountType: AccountType) {
    const { rows } = await this.pool.query<{ id: string; passwordHash: string }>(
      `SELECT id, password_hash AS "passwordHash" FROM members
       WHERE email = $1 AND CASE
         WHEN is_admin THEN 'admin'
         WHEN pharmaceutical_company_id IS NOT NULL THEN 'company'
         ELSE 'pharmacy'
       END = $2`,
      [email, accountType],
    );
    return rows[0];
  }

  async createSession(memberId: string, tokenHash: string, expiresAt: Date) {
    await this.pool.query(
      "INSERT INTO member_sessions (token_hash, member_id, expires_at) VALUES ($1, $2, $3)",
      [tokenHash, memberId, expiresAt],
    );
  }

  async findBySession(tokenHash: string) {
    const { rows: [member] } = await this.pool.query<{
      id: string; email: string; createdAt: Date; pharmacyName: string | null;
      pharmacyAddress: string | null; companyId: string | null; companyName: string | null;
      isAdmin: boolean; pharmacyCoordinates: PharmacyCoordinates | null;
    }>(
      `SELECT m.id, m.email, m.pharmacy_name AS "pharmacyName",
              m.pharmacy_address AS "pharmacyAddress", m.created_at AS "createdAt",
              CASE WHEN m.pharmacy_latitude IS NOT NULL THEN
                jsonb_build_object('latitude', m.pharmacy_latitude, 'longitude', m.pharmacy_longitude)
              END AS "pharmacyCoordinates",
              c.id AS "companyId", c.name AS "companyName", m.is_admin AS "isAdmin"
       FROM member_sessions s JOIN members m ON m.id = s.member_id
       LEFT JOIN pharmaceutical_companies c ON c.id = m.pharmaceutical_company_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    if (!member) return undefined;
    const { id, email, createdAt, companyId, companyName, pharmacyName, pharmacyAddress, pharmacyCoordinates } = member;
    if (member.isAdmin) return { id, email, createdAt, accountType: "admin" } satisfies Member;
    if (companyId && companyName) return { id, email, createdAt, accountType: "company", companyId, companyName } satisfies Member;
    if (pharmacyName !== null) return { id, email, createdAt, accountType: "pharmacy", pharmacyName, pharmacyAddress, pharmacyCoordinates } satisfies Member;
    return undefined;
  }

  async deleteSession(tokenHash: string) {
    await this.pool.query("DELETE FROM member_sessions WHERE token_hash = $1", [tokenHash]);
  }

  async accountCounts() {
    const { rows: [counts] } = await this.pool.query<{ pharmacies: number; companyAccounts: number; companies: number }>(`
      SELECT count(*) FILTER (WHERE pharmacy_name IS NOT NULL)::int AS pharmacies,
             count(*) FILTER (WHERE pharmaceutical_company_id IS NOT NULL)::int AS "companyAccounts",
             (SELECT count(*)::int FROM pharmaceutical_companies) AS companies
      FROM members
    `);
    return counts;
  }
}
