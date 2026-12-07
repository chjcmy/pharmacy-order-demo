import { Column, Entity, PrimaryColumn } from "typeorm";
import type { OrderDetail } from "../../../common/contracts";

@Entity({ name: "orders", synchronize: false })
export class OrderRecord {
  @PrimaryColumn("text")
  id!: string;

  @Column({ type: "text", unique: true, update: false })
  requestKey!: string;

  @Column({ type: "text", update: false })
  fingerprint!: string;

  @Column("jsonb")
  document!: OrderDetail;

  @Column({ type: "bigint", generatedIdentity: "ALWAYS", insert: false, update: false })
  sequence!: string;

  @Column({ type: "text", name: "offer_id", update: false })
  offerId!: string;

  @Column({ type: "uuid", name: "pharmacy_member_id", nullable: true, update: false })
  pharmacyMemberId!: string | null;
}
