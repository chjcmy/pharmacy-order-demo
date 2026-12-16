import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity({ name: "pharmacy_inventory", synchronize: false })
export class PharmacyStockRecord {
  @PrimaryColumn("uuid", { name: "member_id" })
  memberId!: string;

  @PrimaryColumn("bigint", { name: "product_id" })
  productId!: string;

  @Column("integer")
  stock!: number;
}
