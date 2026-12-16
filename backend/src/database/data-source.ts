import { AddOrderPayments1796390000000 } from "./migrations/add-order-payments";
import "reflect-metadata";
import { DataSource } from "typeorm";
import { AddSupplierOfferPriceChangedAt1796299625746 } from "./migrations/add-supplier-offer-price-changed-at";
import { AddSupplierOfferPriceHistory1796299074797 } from "./migrations/add-supplier-offer-price-history";
import { AddSupplierOfferStockUnits1796601600000 } from "./migrations/add-supplier-offer-stock-units";
import { BackfillSupplierOfferStockUnits1796688000000 } from "./migrations/backfill-supplier-offer-stock-units";
import { InitialPharmacySchema1796256000000 } from "./migrations/initial-pharmacy-schema";
import { DrugProductEntity } from "../catalog/drug-product-search/persistence/drug-product.entity";
import { ProductInterestEntity } from "../catalog/product-interest/persistence/product-interest.entity";
import { ProductRegistrationRequestEntity } from "../catalog/product-registration-requests/persistence/product-registration-request.entity";
import { MemberEntity } from "../members/persistence/member.entity";
import { MemberSessionEntity } from "../members/member-auth/persistence/member-session.entity";
import { SupplierOfferStockUnitEntity } from "../inventory/shared/persistence/supplier-offer-stock-unit.entity";
import { SupplierOfferEntity } from "../inventory/shared/persistence/supplier-offer.entity";
import { SupplierOfferPhotoEntity } from "../inventory/company-offers/persistence/supplier-offer-photo.entity";
import { OrderPaymentEntity } from "../orders/payment/persistence/order-payment.entity";
import { OrderRecord } from "../orders/order-placement/persistence/order-record.entity";
import { PharmacyStockRecord } from "../orders/pharmacy-inventory/persistence/pharmacy-stock-record.entity";

export function createDataSource(): DataSource {
  const { POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD } = process.env;
  const port = Number(POSTGRES_PORT);
  if (!POSTGRES_HOST || !POSTGRES_DB || !POSTGRES_USER || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PostgreSQL 연결 설정(POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER)을 확인하세요.");
  }
  return new DataSource({
    type: "postgres",
    host: POSTGRES_HOST,
    port,
    database: POSTGRES_DB,
    username: POSTGRES_USER,
    password: POSTGRES_PASSWORD,
    connectTimeoutMS: 5000,
    ssl: process.env.POSTGRES_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    synchronize: false,
    migrations: [
      InitialPharmacySchema1796256000000,
      AddSupplierOfferPriceHistory1796299074797,
      AddSupplierOfferPriceChangedAt1796299625746,
      AddOrderPayments1796390000000,
      AddSupplierOfferStockUnits1796601600000,
      BackfillSupplierOfferStockUnits1796688000000,
    ],
    migrationsTableName: "typeorm_migrations",
    installExtensions: false,
    entities: [
      DrugProductEntity, ProductInterestEntity, ProductRegistrationRequestEntity,
      MemberEntity, MemberSessionEntity, SupplierOfferEntity, SupplierOfferPhotoEntity,
      SupplierOfferStockUnitEntity, OrderRecord, OrderPaymentEntity, PharmacyStockRecord,
    ],
  });
}
