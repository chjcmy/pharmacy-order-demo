import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Inventory } from "../../common/contracts";
import { POSTGRES_POOL } from "../../database/postgres-pool";
import { inTransaction } from "../../database/transaction";
import type { InventoryUseCases } from "../application/inventory-use-cases";
import { packageUnits } from "../domain/package-units";
import { registerSupplierOffer } from "./register-supplier-offer";

const selectOffer = `
  SELECT o.id, p.name, p.specification, s.name AS supplier, o.stock,
         o.updated_at AS "updatedAt", o.product_id AS "productId",
         CASE WHEN d.item_code IS NOT NULL THEN json_build_object(
           'itemCode', d.item_code,
           'companyName', COALESCE(c.name, d.company_name),
           'mainIngredient', d.main_ingredient
         ) END AS "drugProduct"
  FROM supplier_offers o
  JOIN products p ON p.id = o.product_id
  JOIN suppliers s ON s.id = o.supplier_id
  LEFT JOIN drug_products d ON d.item_code = p.drug_item_code
  LEFT JOIN pharmaceutical_companies c ON c.id = d.pharmaceutical_company_id
`;

export type SupplierOffer = Inventory & { productId: string };

function toInventory({ productId, ...inventory }: SupplierOffer): Inventory {
  return inventory;
}

@Injectable()
export class PostgresInventoryRepository implements InventoryUseCases {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  async inventories(): Promise<Inventory[]> {
    const { rows } = await this.pool.query<SupplierOffer>(selectOffer + " ORDER BY o.id");
    return rows.map(toInventory);
  }

  async companyInventories(companyId: string): Promise<Inventory[]> {
    const { rows } = await this.pool.query<SupplierOffer>(
      selectOffer + " WHERE s.pharmaceutical_company_id = $1 ORDER BY p.name, o.id", [companyId],
    );
    return rows.map(toInventory);
  }

  async companyProducts(companyId: string) {
    const { rows } = await this.pool.query<{ itemCode: string; itemName: string; packageUnit: string | null }>(`
      SELECT item_code AS "itemCode", item_name AS "itemName", package_unit AS "packageUnit"
      FROM drug_products WHERE pharmaceutical_company_id = $1 ORDER BY item_name, item_code
    `, [companyId]);
    return rows.map(({ itemCode, itemName, packageUnit }) => ({ itemCode, itemName, packageUnits: packageUnits(packageUnit) }));
  }

  registerCompanyOffer(companyId: string, input: { itemCode: string; specification: string; stock: number }) {
    return registerSupplierOffer(this.pool, { ...input, supplier: { type: "direct", companyId } });
  }

  async inventory(id: string): Promise<Inventory> {
    return toInventory(await this.findOffer(id));
  }

  async findOffer(id: string, client?: PoolClient): Promise<SupplierOffer> {
    const sql = selectOffer + " WHERE o.id = $1" + (client ? " FOR UPDATE OF o" : "");
    const { rows: [offer] } = await (client ?? this.pool).query<SupplierOffer>(sql, [id]);
    if (!offer) throw new NotFoundException("품목을 찾을 수 없습니다.");
    return offer;
  }

  async setDemoStock(id: string, stock: number): Promise<Inventory> {
    return inTransaction(this.pool, async (client) => {
      const offer = await this.findOffer(id, client);
      const updatedAt = new Date().toISOString();
      await this.changeStock(client, offer, stock, "DEMO_STOCK_SET", updatedAt);
      return { ...toInventory(offer), stock, updatedAt };
    });
  }

  async changeStock(client: PoolClient, item: Inventory, stock: number, reason: string, at: string) {
    await client.query("UPDATE supplier_offers SET stock = $1, updated_at = $2 WHERE id = $3", [stock, at, item.id]);
    await client.query(
      'INSERT INTO inventory_changes (id, "itemId", "beforeStock", "afterStock", reason, at) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), item.id, item.stock, stock, reason, at],
    );
  }
}
