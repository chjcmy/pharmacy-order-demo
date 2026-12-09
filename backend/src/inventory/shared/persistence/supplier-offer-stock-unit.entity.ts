import { Column, Entity, ForeignKey, Index, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";
import { OrderPaymentEntity } from "../../../orders/payment/persistence/order-payment.entity";
import { SupplierOfferEntity } from "./supplier-offer.entity";

const primaryKey = "supplier_offer_stock_units_pkey";

@Entity("supplier_offer_stock_units")
@Index("supplier_offer_stock_units_available_idx", ["offerId", "unitId"], {
  where: "reserved_by_payment_id IS NULL",
})
@Index("supplier_offer_stock_units_payment_idx", ["reservedByPaymentId"], {
  where: "reserved_by_payment_id IS NOT NULL",
})
export class SupplierOfferStockUnitEntity {
  @PrimaryColumn("text", { name: "offer_id", primaryKeyConstraintName: primaryKey })
  @ForeignKey(() => SupplierOfferEntity, { name: "supplier_offer_stock_units_offer_id_fkey" })
  offerId!: string;

  @PrimaryGeneratedColumn("identity", {
    name: "unit_id",
    type: "bigint",
    generatedIdentity: "ALWAYS",
    primaryKeyConstraintName: primaryKey,
  })
  unitId!: string;

  @Column("uuid", { name: "reserved_by_payment_id", nullable: true })
  @ForeignKey(() => OrderPaymentEntity, { name: "supplier_offer_stock_units_reserved_by_payment_id_fkey" })
  reservedByPaymentId!: string | null;
}
