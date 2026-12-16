import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity("pharmacy_product_interest")
@Index("pharmacy_product_interest_period_idx", ["selectedOn", "itemCode", "pharmacyMemberId"])
export class ProductInterestEntity {
  @PrimaryColumn({ name: "item_code", type: "text" })
  itemCode!: string;

  @PrimaryColumn({ name: "pharmacy_member_id", type: "uuid" })
  pharmacyMemberId!: string;

  @PrimaryColumn({
    name: "selected_on", type: "date",
    default: () => "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date",
  })
  selectedOn!: string;

  @Column({ name: "first_selected_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP" })
  firstSelectedAt!: Date;
}
