import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import type { Inventory } from "../../../common/contracts";
import { query } from "../../../database/query";
import { inTransaction } from "../../../database/transaction";
import { PostgresInventoryRepository } from "../../shared/persistence/postgres-inventory.repository";
import { SupplierOfferStockUnitEntity } from "../../shared/persistence/supplier-offer-stock-unit.entity";

@Injectable()
export class CompanyOfferStockRepository {
  constructor(private readonly db: DataSource, private readonly inventory: PostgresInventoryRepository) {}

  async setCompanyOfferSalesPaused(companyId: string, offerId: string, salesPaused: boolean): Promise<void> {
    const { rowCount } = await query(this.db, `
      UPDATE supplier_offers AS offer
      SET sales_paused = $3,
          updated_at = CASE WHEN offer.sales_paused <> $3 THEN $4 ELSE offer.updated_at END
      FROM suppliers AS supplier
      WHERE offer.id = $1 AND supplier.id = offer.supplier_id
        AND supplier.pharmaceutical_company_id = $2
    `, [offerId, companyId, salesPaused, new Date().toISOString()]);
    if (!rowCount) throw new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
  }

  async addCompanyOfferStock(companyId: string, offerId: string, expectedStock: number, quantity: number): Promise<void> {
    await inTransaction(this.db, async (client) => {
      const { rows: [offer] } = await query<Pick<Inventory, "id" | "stock">>(client, `
        SELECT o.id, o.stock
        FROM supplier_offers o
        JOIN suppliers s ON s.id = o.supplier_id
        WHERE o.id = $1 AND s.pharmaceutical_company_id = $2
        FOR UPDATE OF o
      `, [offerId, companyId]);
      if (!offer) {
        throw new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
      }
      if (offer.stock !== expectedStock) {
        throw new ConflictException("재고가 변경됐어요. 현재 수량을 확인한 뒤 다시 추가해 주세요.");
      }

      const nextStock = offer.stock + quantity;
      if (nextStock > 2_147_483_647) {
        throw new BadRequestException("보유 재고가 저장 가능한 최대 수량을 초과합니다.");
      }

      const newStockUnits = Array.from({ length: quantity }, () => ({ offerId: offer.id }));
      const stockUnitRepository = client.manager.getRepository(SupplierOfferStockUnitEntity);
      await stockUnitRepository.insert(newStockUnits);

      await this.inventory.changeStock(client, offer, nextStock, "COMPANY_STOCK_ADDED", new Date().toISOString());
    });
  }
}
