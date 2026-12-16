import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { inTransaction } from "../../database/transaction";
import { PostgresInventoryRepository } from "../../inventory/shared/persistence/postgres-inventory.repository";
import { PostgresOrderRepository } from "../persistence/postgres-order.repository";
import { OrdersService } from "../application/orders.service";
import type { OrderInput } from "../order-placement/domain/order-decision";
import { OrderPaymentRepository } from "./persistence/order-payment.repository";
import { confirmPayment, refundPayment } from "./toss-test.gateway";

@Injectable()
export class OrderPaymentService {
  constructor(private readonly db: DataSource, private readonly inventory: PostgresInventoryRepository,
    private readonly repository: PostgresOrderRepository, private readonly orders: OrdersService,
    private readonly payments: OrderPaymentRepository) {}

  async prepare(member: string, id: string, input: OrderInput) {
    const offer = await this.inventory.findOfferForPayment(input.itemId);
    const price = offer.unitPriceKrw;
    if (!price || price !== input.expectedUnitPriceKrw)
      throw new ConflictException({ code: "OFFER_PRICE_CHANGED", unitPriceKrw: price, message: "현재 판매 단가를 다시 확인해 주세요." });
    if (offer.salesPaused || offer.stock < input.quantity) throw new ConflictException("현재 수량으로 발주할 수 없습니다.");
    const amount = price * input.quantity;
    return await inTransaction(this.db, async runner => {
    const payment = await this.payments.savePending({ id, memberId: member, input, amount, orderName: offer.name }, runner);
    if (!payment) throw new ConflictException("새 결제 요청으로 다시 시도해 주세요.");
    const reservedCount = await this.inventory.countReservedStockUnits(runner, input.itemId, id);
    if(reservedCount === input.quantity) {
      return { orderId: id, ...payment };
    }
    if (reservedCount > 0) throw new ConflictException("이미 발주 중인 품목이 있습니다. 잠시 후 다시 시도해 주세요.");
    const lockedUnitIds = await this.inventory.lockAvailableStockUnits(runner, input.itemId, input.quantity);
    if (lockedUnitIds.length !== input.quantity) throw new ConflictException("현재 수량으로 발주할 수 없습니다.");
    await this.inventory.reserveStockUnits(runner, input.itemId, lockedUnitIds, id);
    return { orderId: id, ...payment };
    });
  }

  async confirm(member: string, id: string, amount: number, key: string) {
    const orderId = await inTransaction(this.db, async runner => {
      const intent = await this.payments.lockByMember(runner, id, member);
      if (!intent) throw new NotFoundException("결제 요청을 찾을 수 없습니다.");
      if (intent.amount !== amount || (intent.paymentKey && intent.paymentKey !== key)) throw new BadRequestException("결제 정보가 일치하지 않습니다.");
      if (intent.status === "PAID") return intent.orderId;
      if (intent.status === "REFUNDED") return null;
      if (intent.paymentKey) return null; // 승인 후 취소가 결정된 요청을 재시도한다.
      const reservedCount = await this.inventory.countReservedStockUnits(runner, intent.input.itemId, id);
      if (reservedCount !== intent.input.quantity) throw new ConflictException("예약 수량이 주문 수량과 일치하지 않아 결제를 진행할 수 없습니다.");
      const payment = await confirmPayment(id, amount, key);
      if (payment.orderId !== id || payment.paymentKey !== key || payment.totalAmount !== amount || payment.status !== "DONE")
        throw new ConflictException("토스 결제 승인 정보를 확인할 수 없습니다.");
      let acceptedId: string | null = null;
      try {
        const order = await this.repository.withOrderTransaction(runner, id, tx => this.orders.placeInTransaction(tx, intent.input, id, member));
        if (order.status === "ACCEPTED") acceptedId = order.id;
      } catch (error) {
        if (!(error instanceof ConflictException || error instanceof BadRequestException || error instanceof NotFoundException)) throw error;
      }
      if (acceptedId) {
          const consumed = await this.inventory.consumeReservedStockUnits(runner, intent.input.itemId, id);
          if (consumed !== intent.input.quantity) throw new ConflictException("결제 승인 후 발주 확정에 실패 했습니다");
        }
      await this.payments.saveApproval(runner, id, {
        paymentKey: key,
        orderId: acceptedId,
        status: acceptedId ? "PAID" : "PENDING",
      });
      return acceptedId;
    });
    if (!orderId) {
      await inTransaction(this.db, async runner => {
        const intent = await this.payments.lockByMember(runner, id, member);
        if (!intent) throw new NotFoundException("결제 요청을 찾을 수 없습니다.");
        if (intent.status === "REFUNDED") return;
        await refundPayment(id, key);
        await this.payments.markRefunded(runner, id);
      });
      throw new ConflictException("발주 조건이 달라져 승인된 결제를 전액 취소했습니다.");
    }
    return { id: orderId };
  }
}
