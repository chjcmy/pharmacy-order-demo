import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddOrderPayments1796390000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE order_payments (
      id uuid PRIMARY KEY, member_id uuid NOT NULL REFERENCES members(id),
      input jsonb NOT NULL, amount bigint NOT NULL CHECK (amount > 0),
      order_name text NOT NULL, payment_key text UNIQUE, order_id text REFERENCES orders(id),
      status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','REFUNDED')),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }
  async down(runner: QueryRunner) { await runner.query("DROP TABLE order_payments"); }
}
