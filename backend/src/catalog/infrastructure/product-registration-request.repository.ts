import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { POSTGRES_POOL } from "../../database/postgres-pool";

export type ProductRegistrationRequestSummary = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  pharmacyCount: number;
  lastRequestedAt: Date;
};

@Injectable()
export class ProductRegistrationRequestRepository {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  async create(pharmacyMemberId: string, itemCode: string) {
    const { rowCount } = await this.pool.query(`
      INSERT INTO pharmacy_product_registration_requests (pharmacy_member_id, item_code)
      VALUES ($1, $2)
    `, [pharmacyMemberId, itemCode]);
    return rowCount ?? 0;
  }

  async list() {
    const { rows } = await this.pool.query<ProductRegistrationRequestSummary>(`
      SELECT d.item_code AS "itemCode", d.item_name AS "itemName",
             d.company_name AS "companyName",
             COUNT(DISTINCT r.pharmacy_member_id)::integer AS "pharmacyCount",
             MAX(r.requested_at) AS "lastRequestedAt"
      FROM pharmacy_product_registration_requests AS r
      JOIN drug_products AS d ON d.item_code = r.item_code
      GROUP BY d.item_code
      ORDER BY "lastRequestedAt" DESC, d.item_code
    `);
    return rows;
  }
}
