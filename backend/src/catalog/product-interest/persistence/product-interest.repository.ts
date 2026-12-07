import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { query } from "../../../database/query";
import { DrugProductEntity } from "../../drug-product-search/persistence/drug-product.entity";
import { ProductInterestEntity } from "./product-interest.entity";

type ProductInterest = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  pharmacyCount: number;
  orderable: boolean;
};

@Injectable()
export class ProductInterestRepository {
  constructor(private readonly db: DataSource) {}

  async record(pharmacyMemberId: string, itemCode: string) {
    const { rows: [result] } = await query<{ knownProduct: boolean }>(this.db, `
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

  list(days: number) {
    const interest = this.db.getRepository(ProductInterestEntity)
      .createQueryBuilder("selection")
      .select("selection.itemCode", "item_code")
      .addSelect("COUNT(DISTINCT selection.pharmacyMemberId)::integer", "pharmacy_count")
      .where("selection.selectedOn >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date - (CAST(:days AS integer) - 1)", { days })
      .groupBy("selection.itemCode");

    return this.db.getRepository(DrugProductEntity)
      .createQueryBuilder("d")
      .addCommonTableExpression(interest, "interest")
      .innerJoin("interest", "i", "d.itemCode = i.item_code")
      .select("d.itemCode", "itemCode")
      .addSelect("d.itemName", "itemName")
      .addSelect("d.companyName", "companyName")
      .addSelect("i.pharmacy_count", "pharmacyCount")
      .addSelect(`EXISTS (
        SELECT 1 FROM products p JOIN supplier_offers o ON o.product_id = p.id
        WHERE p.drug_item_code = d.itemCode AND o.stock > 0 AND NOT o.sales_paused
      )`, "orderable")
      .orderBy("i.pharmacy_count", "DESC")
      .addOrderBy("d.itemCode")
      .getRawMany<ProductInterest>();
  }
}
