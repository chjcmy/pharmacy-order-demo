import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { POSTGRES_POOL } from "../../database/postgres-pool";

type ProductInterest = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  pharmacyCount: number;
  orderable: boolean;
};

@Injectable()
export class ProductInterestRepository {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  async record(pharmacyMemberId: string, itemCode: string) {
    const { rows: [result] } = await this.pool.query<{ knownProduct: boolean }>(`
      WITH target AS (
        SELECT item_code FROM drug_products WHERE item_code = $2
      ), selection AS (
        INSERT INTO pharmacy_product_interest (item_code, pharmacy_member_id)
        SELECT item_code, $1 FROM target
        ON CONFLICT (item_code, pharmacy_member_id, selected_on) DO NOTHING
      )
      SELECT EXISTS (SELECT 1 FROM target) AS "knownProduct"
    `, [pharmacyMemberId, itemCode]);
    return result.knownProduct;
  }

  async list(days: number) {
    const { rows } = await this.pool.query<ProductInterest>(`
      WITH interest AS (
        SELECT item_code, COUNT(DISTINCT pharmacy_member_id)::integer AS pharmacy_count
        FROM pharmacy_product_interest
        WHERE selected_on >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date - ($1::integer - 1)
        GROUP BY item_code
      )
      SELECT d.item_code AS "itemCode", d.item_name AS "itemName", d.company_name AS "companyName",
             i.pharmacy_count AS "pharmacyCount", EXISTS (
               SELECT 1
               FROM products p
               JOIN supplier_offers o ON o.product_id = p.id
               WHERE p.drug_item_code = d.item_code AND o.stock > 0 AND NOT o.sales_paused
             ) AS orderable
      FROM interest i
      JOIN drug_products d ON d.item_code = i.item_code
      ORDER BY i.pharmacy_count DESC, d.item_code
    `, [days]);
    return rows;
  }
}
