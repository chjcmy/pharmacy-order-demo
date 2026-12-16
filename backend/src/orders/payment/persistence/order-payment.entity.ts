import { Column, Entity, PrimaryColumn } from "typeorm";
import type { OrderInput } from "../../order-placement/domain/order-decision";

@Entity({ name: "order_payments", synchronize: false })
export class OrderPaymentEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column("uuid", { name: "member_id" })
  memberId!: string;

  @Column("jsonb")
  input!: OrderInput;

  @Column("bigint")
  amount!: string;

  @Column("text", { name: "order_name" })
  orderName!: string;

  @Column("text", { name: "payment_key", nullable: true, unique: true })
  paymentKey!: string | null;

  @Column("text", { name: "order_id", nullable: true })
  orderId!: string | null;

  @Column("text", { default: "PENDING" })
  status!: "PENDING" | "PAID" | "REFUNDED";

  @Column("timestamptz", { name: "created_at", default: () => "now()" })
  createdAt!: Date;
}
