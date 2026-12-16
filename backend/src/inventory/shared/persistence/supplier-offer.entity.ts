import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("supplier_offers")
export class SupplierOfferEntity {
  @PrimaryColumn("text")
  id!: string;

  @Column("bigint", { name: "product_id" })
  productId!: string;

  @Column("bigint", { name: "supplier_id" })
  supplierId!: string;

  @Column("integer")
  stock!: number;

  @Column("text", { name: "updated_at" })
  updatedAt!: string;

  @Column("boolean", { name: "sales_paused", default: false })
  salesPaused!: boolean;

  @Column("integer", { name: "unit_price_krw", nullable: true })
  unitPriceKrw!: number | null;

  @Column("timestamptz", { name: "price_changed_at", nullable: true })
  priceChangedAt!: Date | null;
}
