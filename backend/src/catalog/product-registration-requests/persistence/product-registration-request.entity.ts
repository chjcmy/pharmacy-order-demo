import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("pharmacy_product_registration_requests")
export class ProductRegistrationRequestEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "item_code", type: "text" })
  itemCode!: string;

  @Column({ name: "pharmacy_member_id", type: "uuid" })
  pharmacyMemberId!: string;

  @Column({ name: "requested_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP" })
  requestedAt!: Date;
}
