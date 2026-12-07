// Run after npm run build with node --env-file=.env test/payment-postgres.mjs.
// Uses the development database with an outer rollback and a simulated payment provider.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDataSource } from "../dist/src/database/data-source.js";
import { OrdersService } from "../dist/src/orders/application/orders.service.js";
import { OrderPaymentRepository } from "../dist/src/orders/payment/persistence/order-payment.repository.js";
import { OrderPaymentService } from "../dist/src/orders/payment/order-payment.service.js";
import { PostgresOrderRepository } from "../dist/src/orders/persistence/postgres-order.repository.js";
import { PostgresInventoryRepository } from "../dist/src/inventory/persistence/postgres-inventory.repository.js";

const db = await createDataSource().initialize();
const runner = db.createQueryRunner();
await runner.connect();
await runner.startTransaction();
try {
  const [seed] = await runner.query("SELECT member_id, input FROM order_payments LIMIT 1");
  assert.ok(seed, "약국 계정으로 결제 준비 한 건이 필요합니다.");
  const inventory = new PostgresInventoryRepository(db);
  const repository = new PostgresOrderRepository(db, inventory);
  const payments = new OrderPaymentRepository(runner);
  const service = new OrderPaymentService(runner.manager, inventory, repository, new OrdersService(repository), payments);
  const [available] = await runner.query("SELECT id FROM supplier_offers WHERE stock > 0 AND unit_price_krw > 0 AND NOT sales_paused LIMIT 1");
  const offer = await inventory.findOffer(available.id, runner);
  const pending = {
    id: randomUUID(), memberId: seed.member_id,
    input: { itemId: offer.id, quantity: 1, expectedUnitPriceKrw: offer.unitPriceKrw },
    amount: offer.unitPriceKrw, orderName: offer.name,
  };
  const firstPayment = await payments.savePending(pending);
  assert.deepEqual(firstPayment, { orderName: pending.orderName, amount: pending.amount });
  assert.deepEqual(await payments.savePending(pending), firstPayment);
  assert.equal(await payments.savePending({ ...pending, input: { ...pending.input, quantity: 2 } }), undefined);
  let approvals = 0, refunds = 0;
  for (const shouldRefund of [false, true]) {
    const id = randomUUID(), key = randomUUID(), price = offer.unitPriceKrw + Number(shouldRefund);
    await runner.query("INSERT INTO order_payments(id,member_id,input,amount,order_name) VALUES ($1,$2,$3,$4,$5)",
      [id, seed.member_id, { itemId: offer.id, quantity: 1, expectedUnitPriceKrw: price }, price, offer.name]);
    globalThis.fetch = async url => {
      if (url.endsWith("/cancel")) refunds++;
      else approvals++;
      return Response.json({ paymentKey: key, orderId: id, totalAmount: price, status: url.endsWith("/cancel") ? "CANCELED" : "DONE" });
    };
    const confirm = () => service.confirm(seed.member_id, id, price, key);
    if (shouldRefund) {
      await assert.rejects(confirm, /전액 취소/);
      await assert.rejects(confirm, /전액 취소/);
    } else {
      const first = await confirm();
      assert.ok(first.id);
      assert.deepEqual(await confirm(), first);
    }
  }
  assert.equal(approvals, 2);
  assert.equal(refunds, 1);
  assert.equal((await inventory.findOffer(offer.id, runner)).stock, offer.stock - 1);
  console.log("승인, 중복 콜백, 가격 변경 전액 취소, 재고 1회 차감 확인");
} finally {
  await runner.rollbackTransaction();
  await runner.release();
  await db.destroy();
}
