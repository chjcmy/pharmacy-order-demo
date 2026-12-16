import { Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { DrugProductEntity } from "../../../catalog/drug-product-search/persistence/drug-product.entity";
import { query } from "../../../database/query";
import { inTransaction } from "../../../database/transaction";
import type { CompanyProduct } from "../application/company-offers.types";
import { packageUnits } from "../domain/package-units";
import { S3OfferPhotoStore } from "../integrations/s3-offer-photo-store";
import { registerSupplierOffer, type SupplierOfferRegistration } from "./register-supplier-offer";
import { SupplierOfferPhotoEntity } from "./supplier-offer-photo.entity";

const ownedOffer = `
  SELECT offer.id FROM supplier_offers offer
  JOIN suppliers supplier ON supplier.id = offer.supplier_id
  WHERE offer.id = $1 AND supplier.pharmaceutical_company_id = $2
`;

@Injectable()
export class CompanyOffersRepository {
  constructor(private readonly db: DataSource, private readonly photos: S3OfferPhotoStore) {}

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
}
