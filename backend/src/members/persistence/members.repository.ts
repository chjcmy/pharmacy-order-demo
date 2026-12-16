import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { query } from "../../database/query";
import type { PharmacyCoordinates } from "../domain/pharmacy-coordinates";
import type { AccountType, Member } from "../domain/member";
import type { MemberStore } from "../application/member-store";
import { MemberSessionEntity } from "../member-auth/persistence/member-session.entity";
import { MemberEntity } from "./member.entity";

@Injectable()
export class MembersRepository implements MemberStore {
  constructor(private readonly db: DataSource) {}

  async create(id: string, email: string, pharmacyName: string, pharmacyAddress: string, passwordHash: string, documentKey?: string, coordinates?: PharmacyCoordinates | null) {
    const { rows } = await query<Member>(this.db,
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
    return this.db.getRepository(MemberEntity).existsBy({ businessDocumentKey: documentKey });
  }

  async credentials(email: string, accountType: AccountType) {
    return this.db.getRepository(MemberEntity).createQueryBuilder("member")
      .select("member.id", "id")
      .addSelect("member.passwordHash", "passwordHash")
      .where("member.email = :email", { email })
      .andWhere(`CASE
         WHEN member.isAdmin THEN 'admin'
         WHEN member.pharmaceuticalCompanyId IS NOT NULL THEN 'company'
         ELSE 'pharmacy'
       END = :accountType`, { accountType })
      .getRawOne<{ id: string; passwordHash: string }>();
  }

  async createSession(memberId: string, tokenHash: string, expiresAt: Date) {
    await this.db.getRepository(MemberSessionEntity).insert({ tokenHash, memberId, expiresAt });
  }

  async findBySession(tokenHash: string) {
    const { rows: [member] } = await query<{
      id: string; email: string; createdAt: Date; pharmacyName: string | null;
      pharmacyAddress: string | null; companyId: string | null; companyName: string | null;
      isAdmin: boolean; pharmacyCoordinates: PharmacyCoordinates | null;
    }>(this.db,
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
    await this.db.getRepository(MemberSessionEntity).delete({ tokenHash });
  }

  async accountCounts() {
    const { rows: [counts] } = await query<{ pharmacies: number; companyAccounts: number; companies: number }>(this.db, `
      SELECT count(*) FILTER (WHERE pharmacy_name IS NOT NULL)::int AS pharmacies,
             count(*) FILTER (WHERE pharmaceutical_company_id IS NOT NULL)::int AS "companyAccounts",
             (SELECT count(*)::int FROM pharmaceutical_companies) AS companies
      FROM members
    `);
    return counts;
  }
}
