import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DataSource, type QueryRunner } from "typeorm";
import { DrugProductEntity } from "../../catalog/drug-product-search/persistence/drug-product.entity";
import type { Inventory } from "../../common/contracts";
import { query } from "../../database/query";
import { inTransaction } from "../../database/transaction";
import type { CompanyOfferPriceInput, CompanyOfferPriceResult } from "../company-offer-prices/application/company-offer-price.types";
import { SupplierOfferPhotoEntity } from "../company-offers/persistence/supplier-offer-photo.entity";
import { SupplierOfferEntity } from "./supplier-offer.entity";
import type { CompanyProduct, InventoryUseCases } from "../application/inventory-use-cases";
import { packageUnits } from "../company-offers/domain/package-units";
import { registerSupplierOffer, type SupplierOfferRegistration } from "../company-offers/persistence/register-supplier-offer";
import { S3OfferPhotoStore } from "../company-offers/integrations/s3-offer-photo-store";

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

const ownedOffer = `
  SELECT offer.id FROM supplier_offers offer
  JOIN suppliers supplier ON supplier.id = offer.supplier_id
  WHERE offer.id = $1 AND supplier.pharmaceutical_company_id = $2
`;

function toInventory({ productId, ...inventory }: SupplierOffer): Inventory {
  return inventory;
}

@Injectable()
export class PostgresInventoryRepository implements InventoryUseCases {
  constructor(private readonly db: DataSource, private readonly photos: S3OfferPhotoStore) {}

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

  async setCompanyOfferPhoto(companyId: string, offerId: string, contentType: string, contents: Buffer): Promise<void> {
    const ids = [offerId, companyId];
    const missing = () => new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
    if (!(await query(this.db, ownedOffer, ids)).rowCount) throw missing();
    const version = randomUUID();
    const key = this.photos.key(version);
    await this.photos.put(key, contentType, contents);

    let oldKey: string | null | undefined;
    try {
      oldKey = await inTransaction(this.db, async (client) => {
        if (!(await query(client, ownedOffer + " FOR UPDATE OF offer", ids)).rowCount) throw missing();
        const { rows: [previous] } = await query<{ object_key: string | null }>(client,
          "SELECT object_key FROM supplier_offer_photos WHERE offer_id = $1 FOR UPDATE", [offerId],
        );
        await query(client, `
          INSERT INTO supplier_offer_photos (offer_id, version, content_type, object_key)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (offer_id) DO UPDATE SET version = EXCLUDED.version,
            content_type = EXCLUDED.content_type, object_key = EXCLUDED.object_key, contents = NULL
        `, [offerId, version, contentType, key]);
        return previous?.object_key;
      });
    } catch (error) {
      const attached = await query(this.db,
        "SELECT 1 FROM supplier_offer_photos WHERE object_key = $1", [key],
      ).catch(() => null);
      if (attached?.rowCount === 0) await this.photos.remove(key);
      throw error;
    }
    if (oldKey) await this.photos.remove(oldKey);
  }

  async offerPhoto(offerId: string) {
    const photo = await this.db.getRepository(SupplierOfferPhotoEntity).findOneBy({ offerId });
    if (!photo) throw new NotFoundException("등록된 판매 품목 사진이 없습니다.");
    const contents = photo.objectKey ? await this.photos.get(photo.objectKey) : photo.contents;
    if (!contents) throw new ServiceUnavailableException("판매 품목 사진을 불러오지 못했습니다.");
    return { contentType: photo.contentType, contents };
  }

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

  async setCompanyOfferPrice({ companyId, offerId, unitPriceKrw }: CompanyOfferPriceInput): Promise<CompanyOfferPriceResult> {

    const changedAt: Date = new Date();

    const { rows: [price] } = await query<Omit<CompanyOfferPriceResult, "offerId">>(this.db, `
      UPDATE supplier_offers AS offer SET unit_price_krw = $3, price_changed_at = CASE WHEN offer.unit_price_krw <> $3 THEN $4 ELSE offer.price_changed_at END
      FROM suppliers AS supplier
      WHERE offer.id = $1 AND offer.supplier_id = supplier.id
        AND supplier.pharmaceutical_company_id = $2
      RETURNING OLD.unit_price_krw AS "previousPrice",
          NEW.unit_price_krw AS "newPrice",
          NEW.price_changed_at AS "changedAt"
    `, [offerId, companyId, unitPriceKrw, changedAt]);
    if (!price) throw new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
    return { offerId, ...price };
  }

  async addCompanyOfferStock(companyId: string, offerId: string, expectedStock: number, quantity: number): Promise<void> {
    await inTransaction(this.db, async (client) => {
      const { rows: [offer] } = await query<SupplierOffer>(client,
        selectOffer + " WHERE o.id = $1 AND s.pharmaceutical_company_id = $2 FOR UPDATE OF o",
        [offerId, companyId],
      );
      if (!offer) throw new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
      if (offer.stock !== expectedStock) throw new ConflictException("재고가 변경됐어요. 현재 수량을 확인한 뒤 다시 추가해 주세요.");
      const stock = offer.stock + quantity;
      if (stock > 2_147_483_647) throw new BadRequestException("보유 재고가 저장 가능한 최대 수량을 초과합니다.");
      await this.changeStock(client, offer, stock, "COMPANY_STOCK_ADDED", new Date().toISOString());
    });
  }

  async companyProducts(companyId: string): Promise<CompanyProduct[]> {
    const rows = await this.db.getRepository(DrugProductEntity).find({
      select: { itemCode: true, itemName: true, packageUnit: true },
      where: { pharmaceuticalCompanyId: companyId },
      order: { itemName: "ASC", itemCode: "ASC" },
    });
    return rows.map(({ itemCode, itemName, packageUnit }) => ({ itemCode, itemName, packageUnits: packageUnits(packageUnit) }));
  }

  registerCompanyOffer(companyId: string, input: Omit<SupplierOfferRegistration, "supplier">) {
    return registerSupplierOffer(this.db, { ...input, supplier: { type: "direct", companyId } });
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

  async setDemoStock(id: string, stock: number): Promise<Inventory> {
    return inTransaction(this.db, async (client) => {
      const offer = await this.findOffer(id, client);
      const updatedAt = new Date().toISOString();
      await this.changeStock(client, offer, stock, "DEMO_STOCK_SET", updatedAt);
      return { ...toInventory(offer), stock, updatedAt };
    });
  }

  async changeStock(client: QueryRunner, item: Inventory, stock: number, reason: string, at: string) {
    await client.manager.getRepository(SupplierOfferEntity).update(item.id, { stock, updatedAt: at });
    await query(client,
      'INSERT INTO inventory_changes (id, "itemId", "beforeStock", "afterStock", reason, at) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), item.id, item.stock, stock, reason, at],
    );
  }
}
