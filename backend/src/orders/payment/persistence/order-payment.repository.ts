import { Injectable } from "@nestjs/common";
import { DataSource, type QueryRunner } from "typeorm";
import { query } from "../../../database/query";
import type { OrderInput } from "../../order-placement/domain/order-decision";

type PendingPaymentInput = {
  id: string;
  memberId: string;
  input: OrderInput;
  amount: number;
  orderName: string;
};

type ApprovalRecord = {
  input: OrderInput;
  amount: string;
  orderId: string | null;
  paymentKey: string | null;
  status: "PENDING" | "PAID" | "REFUNDED";
};

@Injectable()
export class OrderPaymentRepository {
  constructor(private readonly db: DataSource) {}

  async savePending({ id, memberId, input, amount, orderName }: PendingPaymentInput, runner?: QueryRunner) {
    const { rows: [payment] } = await query<{ orderName: string; amount: string }>(runner ?? this.db, `
      INSERT INTO order_payments (id, member_id, input, amount, order_name)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO UPDATE SET id = excluded.id
      WHERE order_payments.member_id = excluded.member_id
        AND order_payments.input = excluded.input
        AND order_payments.status = 'PENDING'
      RETURNING order_name AS "orderName", amount
    `, [id, memberId, input, amount, orderName]);
    return payment && { orderName: payment.orderName, amount: Number(payment.amount) };
  }
  async lockByMember(runner: QueryRunner, id: string, memberId: string) {
    const { rows: [payment] } = await query<ApprovalRecord>(runner, `
      SELECT input, amount, order_id AS "orderId", payment_key AS "paymentKey", status
      FROM order_payments
      WHERE id = $1 AND member_id = $2
      FOR UPDATE
    `, [id, memberId]);
    return payment && { ...payment, amount: Number(payment.amount) };
  }

  async saveApproval(
    runner: QueryRunner,
    id: string,
    approval: { paymentKey: string; orderId: string | null; status: "PAID" | "PENDING" },
  ) {
    await runner.query(`
      UPDATE order_payments SET payment_key = $2, order_id = $3, status = $4
      WHERE id = $1
    `, [id, approval.paymentKey, approval.orderId, approval.status]);
  }

  async markRefunded(runner: QueryRunner, id: string) {
    await runner.query("UPDATE order_payments SET status = 'REFUNDED' WHERE id = $1", [id]);
  }
}
