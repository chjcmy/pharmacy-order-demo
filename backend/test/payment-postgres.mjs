// Run after npm run build with node --env-file=.env test/payment-postgres.mjs.
// Uses the development database with an outer rollback and a simulated payment provider.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDataSource } from "../dist/src/database/data-source.js";
import { OrdersService } from "../dist/src/orders/application/orders.service.js";
import { OrderPaymentRepository } from "../dist/src/orders/payment/persistence/order-payment.repository.js";
import { OrderPaymentService } from "../dist/src/orders/payment/order-payment.service.js";
import { PostgresOrderRepository } from "../dist/src/orders/persistence/postgres-order.repository.js";
import { PostgresInventoryRepository } from "../dist/src/inventory/shared/persistence/postgres-inventory.repository.js";

const db = await createDataSource().initialize();
const runner = db.createQueryRunner();
await runner.connect();
await runner.startTransaction();
try {
  const [seed] = await runner.query("SELECT member_id, input FROM order_payments LIMIT 1");
  assert.ok(seed, "약국 계정으로 결제 준비 한 건이 필요합니다.");
  const inventory = new PostgresInventoryRepository(db);
  const repository = new PostgresOrderRepository(runner.manager, inventory);
  const payments = new OrderPaymentRepository(runner);
  const orders = new OrdersService(repository);
  const service = new OrderPaymentService(runner.manager, inventory, repository, orders, payments);
  const [available] = await runner.query(`
    SELECT offer.id FROM supplier_offers offer
    WHERE offer.stock > 0 AND offer.unit_price_krw > 0 AND NOT offer.sales_paused
      AND EXISTS (SELECT 1 FROM supplier_offer_stock_units unit
        WHERE unit.offer_id = offer.id AND unit.reserved_by_payment_id IS NULL)
    LIMIT 1
  `);
  assert.ok(available, "예약 가능한 테스트 포장이 필요합니다.");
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
  let approvals = 0, refunds = 0, lookups = 0;
  for (const shouldRefund of [false, true]) {
    const id = randomUUID(), key = randomUUID(), price = offer.unitPriceKrw + Number(shouldRefund);
    const input = { ...pending.input, expectedUnitPriceKrw: price };
    if (shouldRefund) {
      await payments.savePending({ ...pending, id, input, amount: price }, runner);
      const units = await inventory.lockAvailableStockUnits(runner, offer.id, input.quantity);
      assert.equal(units.length, input.quantity);
      await inventory.reserveStockUnits(runner, offer.id, units, id);
    } else {
      await service.prepare(seed.member_id, id, input);
    }
    globalThis.fetch = async (url, request) => {
      if (url.endsWith("/cancel")) refunds++;
      else if (request.method === "GET") lookups++;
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
      assert.equal(await inventory.countReservedStockUnits(runner, offer.id, id), 0);
      assert.equal((await inventory.findOffer(offer.id, runner)).stock, offer.stock - 1);
      const cancel = () => orders.cancelPharmacyOrder(seed.member_id, first.id, "통합 테스트");
      const canceled = await cancel();
      assert.equal(canceled.cancellation.status, "CANCELLED");
      assert.deepEqual(await cancel(), canceled);
      assert.equal((await payments.lockByMember(runner, id, seed.member_id)).status, "REFUNDED");
    }
  }
  assert.equal(approvals, 2);
  assert.equal(refunds, 2);
  assert.equal(lookups, 1);
  assert.equal((await inventory.findOffer(offer.id, runner)).stock, offer.stock);
  console.log("승인 재시도, 예약 소비, 발주 취소 재시도, 전액 취소 및 재고 복구 확인");
} finally {
  await runner.rollbackTransaction();
  await runner.release();
  await db.destroy();
}
