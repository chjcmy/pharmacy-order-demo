import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { DrugProductEntity } from "../../drug-product-search/persistence/drug-product.entity";
import { ProductRegistrationRequestEntity } from "./product-registration-request.entity";

export type ProductRegistrationRequestSummary = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  pharmacyCount: number;
  lastRequestedAt: Date;
};

@Injectable()
export class ProductRegistrationRequestRepository {
  constructor(private readonly db: DataSource) {}

  async create(pharmacyMemberId: string, itemCode: string) {
    const result = await this.db.getRepository(ProductRegistrationRequestEntity)
      .createQueryBuilder()
      .insert()
      .values({ pharmacyMemberId, itemCode })
      .returning("id")
      .updateEntity(false)
      .execute();
    return (result.raw as { id: string }[]).length;
  }

  list() {
    return this.db.getRepository(ProductRegistrationRequestEntity)
      .createQueryBuilder("r")
      .innerJoin(DrugProductEntity, "d", "d.itemCode = r.itemCode")
      .select("d.itemCode", "itemCode")
      .addSelect("d.itemName", "itemName")
      .addSelect("d.companyName", "companyName")
      .addSelect("COUNT(DISTINCT r.pharmacyMemberId)::integer", "pharmacyCount")
      .addSelect("MAX(r.requestedAt)", "lastRequestedAt")
      .groupBy("d.itemCode")
      .orderBy('"lastRequestedAt"', "DESC")
      .addOrderBy("d.itemCode")
      .getRawMany<ProductRegistrationRequestSummary>();
  }
}
