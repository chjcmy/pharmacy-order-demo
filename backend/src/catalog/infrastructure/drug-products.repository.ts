import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { POSTGRES_POOL } from "../../database/postgres-pool";
import { inTransaction } from "../../database/transaction";
import type { DrugProductSearchCategory } from "../domain/drug-product-search-category";
import type { MfdsProductClient } from "./mfds-product.client";

type DrugProduct = Awaited<ReturnType<MfdsProductClient["search"]>>["items"][number];

@Injectable()
export class DrugProductsRepository {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  save(products: DrugProduct[]) {
    return saveDrugProducts(this.pool, products);
  }

  async search(query: string, category: DrugProductSearchCategory) {
    const { rows } = await this.pool.query<DrugProduct & { offerIds: string[] }>(`
      SELECT d.item_code AS "itemCode", d.item_name AS "itemName", d.company_name AS "companyName",
             d.drug_category AS "drugCategory", d.package_unit AS "packageUnit",
             d.main_ingredient AS "mainIngredient", d.storage_method AS "storageMethod",
             d.appearance, to_char(d.permit_date, 'YYYY-MM-DD') AS "permitDate",
             ARRAY(
               SELECT o.id FROM products p JOIN supplier_offers o ON o.product_id = p.id
               WHERE p.drug_item_code = d.item_code ORDER BY o.id
             ) AS "offerIds"
      FROM drug_products d
      WHERE CASE
        WHEN $1 = '' THEN TRUE
        WHEN $2 = 'mainIngredient' THEN strpos(lower(d.main_ingredient), lower($1)) > 0
        WHEN $1 ~ '^[0-9]{9}$' THEN d.item_code = $1
        ELSE strpos(lower(d.item_name), lower($1)) > 0
      END
      ORDER BY d.item_name, d.item_code
      LIMIT 51
    `, [query, category]);
    return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
  }

  async findOfferIds(itemCodes: string[]): Promise<Map<string, string[]>> {
    if (!itemCodes.length) return new Map();
    const { rows } = await this.pool.query<{ itemCode: string; offerIds: string[] }>(`
      SELECT p.drug_item_code AS "itemCode", array_agg(o.id ORDER BY o.id) AS "offerIds"
      FROM products p JOIN supplier_offers o ON o.product_id = p.id
      WHERE p.drug_item_code = ANY($1::text[])
      GROUP BY p.drug_item_code
    `, [itemCodes]);
    return new Map(rows.map(({ itemCode, offerIds }) => [itemCode, offerIds]));
  }
}

export async function saveDrugProducts(db: Pool, products: DrugProduct[]) {
  const byCode = new Map<string, DrugProduct>();
  for (const product of products) {
    const code = product.itemCode?.trim();
    if (code) byCode.set(code, { ...product, itemCode: code });
  }
  if (byCode.size === 0) return 0;

  const records = [...byCode.values()].map((product) => ({
    ...product,
    companyKey: product.companyName?.trim() || null,
  }));
  const companyNames = [...new Set(records.flatMap(({ companyKey }) => companyKey ? [companyKey] : []))];
  return inTransaction(db, async (client) => {
    await client.query(`
      INSERT INTO pharmaceutical_companies (name)
      SELECT name FROM unnest($1::text[]) AS companies(name)
      ORDER BY name COLLATE "C"
      ON CONFLICT (name) DO NOTHING
    `, [companyNames]);

    const { rowCount } = await client.query(`
      INSERT INTO drug_products (
        item_code, item_name, company_name, drug_category, package_unit,
        main_ingredient, storage_method, appearance, permit_date, pharmaceutical_company_id
      )
      SELECT "itemCode", "itemName", "companyName", "drugCategory", "packageUnit",
             "mainIngredient", "storageMethod", appearance, "permitDate", company.id
      FROM jsonb_to_recordset($1::jsonb) AS product(
        "itemCode" text, "itemName" text, "companyName" text, "drugCategory" text,
        "packageUnit" text, "mainIngredient" text, "storageMethod" text,
        appearance text, "permitDate" date, "companyKey" text
      )
      LEFT JOIN pharmaceutical_companies AS company ON company.name = product."companyKey"
      ORDER BY "itemCode" COLLATE "C"
      ON CONFLICT (item_code) DO UPDATE SET
        item_name = EXCLUDED.item_name,
        company_name = EXCLUDED.company_name,
        drug_category = EXCLUDED.drug_category,
        package_unit = EXCLUDED.package_unit,
        main_ingredient = EXCLUDED.main_ingredient,
        storage_method = EXCLUDED.storage_method,
        appearance = EXCLUDED.appearance,
        permit_date = EXCLUDED.permit_date,
        pharmaceutical_company_id = EXCLUDED.pharmaceutical_company_id
    `, [JSON.stringify(records)]);
    return rowCount ?? 0;
  });
}
