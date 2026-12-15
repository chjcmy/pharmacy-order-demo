import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DataSource, In, IsNull, type QueryRunner } from "typeorm";
import type { Inventory } from "../../../common/contracts";
import { query } from "../../../database/query";
import { SupplierOfferStockUnitEntity } from "./supplier-offer-stock-unit.entity";
import { SupplierOfferEntity } from "./supplier-offer.entity";

const selectOffer = `
  SELECT o.id, p.name, p.specification, s.name AS supplier, o.stock, o.sales_paused AS "salesPaused",
         o.updated_at AS "updatedAt", o.product_id AS "productId", photo.version AS "photoVersion",
         o.unit_price_krw AS "unitPriceKrw",
         CASE WHEN d.item_code IS NOT NULL THEN json_build_object(
           'itemCode', d.item_code,
           'companyName', COALESCE(c.name, d.company_name),
           'mainIngredient', d.main_ingredient
         ) END AS "drugProduct"
  FROM supplier_offers o
  JOIN products p ON p.id = o.product_id
  JOIN suppliers s ON s.id = o.supplier_id
  LEFT JOIN supplier_offer_photos photo ON photo.offer_id = o.id
  LEFT JOIN drug_products d ON d.item_code = p.drug_item_code
  LEFT JOIN pharmaceutical_companies c ON c.id = d.pharmaceutical_company_id
`;

export type SupplierOffer = Inventory & { productId: string };
type PaymentOffer = Pick<SupplierOfferEntity, "unitPriceKrw" | "salesPaused" | "stock"> & Pick<Inventory, "name">;

export function toInventory({ productId, ...inventory }: SupplierOffer): Inventory {
  return inventory;
}

@Injectable()
export class PostgresInventoryRepository {

  constructor(private readonly db: DataSource) {}

  async inventories(): Promise<Inventory[]> {
    const { rows } = await query<SupplierOffer>(this.db, selectOffer + " ORDER BY o.id");
    return rows.map(toInventory);
  }

  async companyInventories(companyId: string): Promise<Inventory[]> {
    const { rows } = await query<SupplierOffer>(this.db,
      selectOffer + " WHERE s.pharmaceutical_company_id = $1 ORDER BY p.name, o.id", [companyId],
    );
    return rows.map(toInventory);
  }

  async inventory(id: string): Promise<Inventory> {
    return toInventory(await this.findOffer(id));
  }

  async findOffer(id: string, client?: QueryRunner): Promise<SupplierOffer> {
    const sql = selectOffer + " WHERE o.id = $1" + (client ? " FOR UPDATE OF o" : "");
    const { rows: [offer] } = await query<SupplierOffer>(client ?? this.db, sql, [id]);
    if (!offer) throw new NotFoundException("품목을 찾을 수 없습니다.");
    return offer;
  }

  async findOfferForPayment(id: string): Promise<PaymentOffer> {
    const offer = await this.db.getRepository(SupplierOfferEntity)
      .createQueryBuilder("offer")
      .innerJoin("products", "product", "product.id = offer.productId")
      .select("product.name", "name")
      .addSelect("offer.unitPriceKrw", "unitPriceKrw")
      .addSelect("offer.salesPaused", "salesPaused")
      .addSelect("offer.stock", "stock")
      .where("offer.id = :id", { id })
      .getRawOne<PaymentOffer>();
    if (!offer) throw new NotFoundException("품목을 찾을 수 없습니다.");
    return offer;
  }

  async lockAvailableStockUnits(client: QueryRunner, offerId: string, quantity: number): Promise<string[]> {
    const units = await client.manager.getRepository(SupplierOfferStockUnitEntity)
      .createQueryBuilder("unit")
      .where("unit.offerId = :offerId", { offerId })
      .andWhere("unit.reservedByPaymentId IS NULL")
      .orderBy("unit.unitId", "ASC")
      .take(quantity)
      .setLock("pessimistic_write")
      .setOnLocked("skip_locked")
      .getMany();
    return units.map(({ unitId }) => unitId);
  }

  async changeStock(client: QueryRunner, item: Pick<Inventory, "id" | "stock">, stock: number, reason: string, at: string) {
    await client.manager.getRepository(SupplierOfferEntity).update(item.id, { stock, updatedAt: at });
    await query(client,
      'INSERT INTO inventory_changes (id, "itemId", "beforeStock", "afterStock", reason, at) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), item.id, item.stock, stock, reason, at],
    );
  }

  async reserveStockUnits(runner: QueryRunner, itemId: string, lockedUnitIds: string[], id: string) {

    const stockUnitRepository = runner.manager.getRepository(SupplierOfferStockUnitEntity);

    const result = await stockUnitRepository.update({
      offerId: itemId,
      unitId: In(lockedUnitIds),
      reservedByPaymentId: IsNull()
    }, {
      reservedByPaymentId: id
    });

    if (result.affected !== lockedUnitIds.length) {
      throw new ConflictException("수가 맞지 않습니다.");
    }
  }

  async countAvailableStockUnits(offerId: string): Promise<number> {
    const stockUnitRepository = this.db.getRepository(SupplierOfferStockUnitEntity);
    return stockUnitRepository.count({
      where: {
        offerId,
        reservedByPaymentId: IsNull()
      }
    });
  }

  async countReservedStockUnits(runner: QueryRunner, offerId: string, paymentId: string): Promise<number> {
    const stockUnitRepository = runner.manager.getRepository(SupplierOfferStockUnitEntity);
    return stockUnitRepository.count({
      where: {
        offerId,
        reservedByPaymentId: paymentId
      }
    });
  }

  async consumeReservedStockUnits(runner: QueryRunner, offerId: string, paymentId: string): Promise<number> {
    const stockUnitRepository = runner.manager.getRepository(SupplierOfferStockUnitEntity);
    const result = await stockUnitRepository.delete({
      offerId,
      reservedByPaymentId: paymentId
    });
    return result.affected ?? 0;
  }
}