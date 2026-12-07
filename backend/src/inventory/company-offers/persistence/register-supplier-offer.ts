import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { query } from "../../../database/query";
import { inTransaction } from "../../../database/transaction";
import { packageUnits } from "../domain/package-units";

export type SupplierOfferRegistration = {
  itemCode: string;
  specification: string;
  stock: number;
  unitPriceKrw: number;
  supplier: { type: "direct"; companyId?: string } | { type: "wholesale"; name: string };
};

export function registerSupplierOffer(db: DataSource, input: SupplierOfferRegistration) {
  return inTransaction(db, async (client) => {
    const authorizedCompany = input.supplier.type === "direct" ? input.supplier.companyId ?? null : null;
    const { rows: [drug] } = await query<{
      name: string;
      companyId: string | null;
      companyName: string | null;
      packageUnit: string | null;
    }>(client, `
      SELECT d.item_name AS name, c.id AS "companyId", c.name AS "companyName", d.package_unit AS "packageUnit"
      FROM drug_products d
      LEFT JOIN pharmaceutical_companies c ON c.id = d.pharmaceutical_company_id
      WHERE d.item_code = $1
        AND ($2::bigint IS NULL OR d.pharmaceutical_company_id = $2)
      FOR SHARE OF d
    `, [input.itemCode, authorizedCompany]);
    if (!drug) throw new NotFoundException("등록할 수 있는 식약처 허가 품목을 찾지 못했습니다.");
    if (authorizedCompany && !packageUnits(drug.packageUnit).includes(input.specification)) {
      throw new BadRequestException("해당 품목의 식약처 포장 단위를 선택해 주세요.");
    }

    const direct = input.supplier.type === "direct";
    const supplierName = input.supplier.type === "wholesale" ? input.supplier.name : drug.companyName;
    if (!supplierName) throw new BadRequestException("이 품목에 연결된 허가 업체가 없습니다.");
    const companyId = direct ? drug.companyId : null;

    const { rows: [supplier] } = await query<{ id: string }>(client, `
      INSERT INTO suppliers (name, pharmaceutical_company_id)
      VALUES ($1, $2)
      ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
        WHERE suppliers.pharmaceutical_company_id IS NOT DISTINCT FROM EXCLUDED.pharmaceutical_company_id
      RETURNING id
    `, [supplierName, companyId]);
    if (!supplier) throw new ConflictException("같은 이름의 공급처가 다른 유형으로 등록돼 있습니다.");

    const { rows: [product] } = await query<{ id: string }>(client, `
      INSERT INTO products (name, specification, drug_item_code)
      VALUES ($1, $2, $3)
      ON CONFLICT (name, specification) DO UPDATE SET drug_item_code = EXCLUDED.drug_item_code
        WHERE products.drug_item_code IS NULL OR products.drug_item_code = EXCLUDED.drug_item_code
      RETURNING id
    `, [drug.name, input.specification, input.itemCode]);
    if (!product) throw new ConflictException("같은 이름과 규격의 판매 품목에 다른 식약처 품목코드가 연결돼 있습니다.");

    const { rowCount } = await query(client, `
      INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at, unit_price_krw)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (product_id, supplier_id) DO NOTHING
    `, [randomUUID(), product.id, supplier.id, input.stock, new Date().toISOString(), input.unitPriceKrw]);

    return { supplierName, productName: drug.name, created: rowCount === 1 };
  });
}
