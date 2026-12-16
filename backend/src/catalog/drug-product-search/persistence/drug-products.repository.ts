import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { query as executeQuery } from "../../../database/query";
import { inTransaction } from "../../../database/transaction";
import type { DrugProductSearchCategory } from "../domain/drug-product-search-category";
import { DrugProductEntity } from "./drug-product.entity";
import type { MfdsProductClient } from "../integrations/mfds-product.client";

type DrugProduct = Awaited<ReturnType<MfdsProductClient["search"]>>["items"][number];

@Injectable()
export class DrugProductsRepository {
  constructor(private readonly db: DataSource) {}

  save(products: DrugProduct[]) {
    return saveDrugProducts(this.db, products);
  }

  async search(query: string, category: DrugProductSearchCategory) {
    const rows = await this.db.getRepository(DrugProductEntity)
      .createQueryBuilder("d")
      .select("d.itemCode", "itemCode")
      .addSelect("d.itemName", "itemName")
      .addSelect("d.companyName", "companyName")
      .addSelect("d.drugCategory", "drugCategory")
      .addSelect("d.packageUnit", "packageUnit")
      .addSelect("d.mainIngredient", "mainIngredient")
      .addSelect("d.storageMethod", "storageMethod")
      .addSelect("d.appearance", "appearance")
      .addSelect("to_char(d.permitDate, 'YYYY-MM-DD')", "permitDate")
      .addSelect(`ARRAY(
        SELECT o.id FROM products p JOIN supplier_offers o ON o.product_id = p.id
        WHERE p.drug_item_code = d.itemCode ORDER BY o.id
      )`, "offerIds")
      .where(`CASE
        WHEN :query = '' THEN TRUE
        WHEN :category = 'mainIngredient' THEN strpos(lower(d.mainIngredient), lower(:query)) > 0
        WHEN :query ~ '^[0-9]{9}$' THEN d.itemCode = :query
        ELSE strpos(lower(d.itemName), lower(:query)) > 0
      END`, { query, category })
      .orderBy("d.itemName")
      .addOrderBy("d.itemCode")
      .limit(51)
      .getRawMany<DrugProduct & { offerIds: string[] }>();
    return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
  }

  async findOfferIds(itemCodes: string[]): Promise<Map<string, string[]>> {
    if (!itemCodes.length) return new Map();
    const { rows } = await executeQuery<{ itemCode: string; offerIds: string[] }>(this.db, `
      SELECT p.drug_item_code AS "itemCode", array_agg(o.id ORDER BY o.id) AS "offerIds"
      FROM products p JOIN supplier_offers o ON o.product_id = p.id
      WHERE p.drug_item_code = ANY($1::text[])
      GROUP BY p.drug_item_code
    `, [itemCodes]);
    return new Map(rows.map(({ itemCode, offerIds }) => [itemCode, offerIds]));
  }
}

export async function saveDrugProducts(db: DataSource, products: DrugProduct[]) {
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
    await executeQuery(client, `
      INSERT INTO pharmaceutical_companies (name)
      SELECT name FROM unnest($1::text[]) AS companies(name)
      ORDER BY name COLLATE "C"
      ON CONFLICT (name) DO NOTHING
    `, [companyNames]);

    const { rowCount } = await executeQuery(client, `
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
