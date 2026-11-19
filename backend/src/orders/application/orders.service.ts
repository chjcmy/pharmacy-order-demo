import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import type { Inventory, Order, OrderDetail, SupplierOfferComparison } from "../../common/contracts";
import { canReorder, decideOrder, type OrderInput } from "../domain/order-decision";

export const ORDERS_USE_CASES = Symbol("ORDERS_USE_CASES");
export const ORDER_REPOSITORY = Symbol("ORDER_REPOSITORY");

type Result<T> = T | Promise<T>;

export interface OrderQueries {
  orders(): Result<Order[]>;
  order(id: string): Result<OrderDetail>;
  supplierOffers(id: string): Result<SupplierOfferComparison[]>;
}

export interface OrdersUseCases extends OrderQueries {
  createOrder(input: OrderInput, requestKey: string, pharmacyMemberId?: string): Result<OrderDetail>;
}

export type OrderOffer = Inventory & { productId: string };

export interface OrderTransaction {
  findByRequestKey(key: string): Promise<{ fingerprint: string; document: OrderDetail } | undefined>;
  lockOffer(id: string): Promise<OrderOffer>;
  parentOrder(id: string): Promise<{ order: OrderDetail; productId: string }>;
  deductStock(offer: OrderOffer, order: OrderDetail): Promise<void>;
  save(order: OrderDetail, requestKey: string, fingerprint: string, pharmacyMemberId?: string): Promise<void>;
}

export interface OrderRepository extends OrderQueries {
  transact<T>(requestKey: string, work: (tx: OrderTransaction) => Promise<T>): Promise<T>;
}

@Injectable()
export class OrdersService implements OrdersUseCases {
  constructor(@Inject(ORDER_REPOSITORY) private readonly repository: OrderRepository) {}

  orders() {
    return this.repository.orders();
  }

  order(id: string) {
    return this.repository.order(id);
  }

  supplierOffers(id: string) {
    return this.repository.supplierOffers(id);
  }

  async createOrder(input: OrderInput, requestKey: string, pharmacyMemberId?: string): Promise<OrderDetail> {
    if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 10000) {
      throw new BadRequestException("발주 수량은 1~10,000 사이의 정수여야 합니다.");
    }
    const fingerprint = JSON.stringify([input.itemId, input.quantity, input.parentOrderId ?? null, ...(pharmacyMemberId ? [pharmacyMemberId] : [])]);

    return this.repository.transact(requestKey, async (tx) => {
      const existing = await tx.findByRequestKey(requestKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          throw new ConflictException("같은 요청 키로 다른 주문을 보낼 수 없습니다.");
        }
        return existing.document;
      }

      const offer = await tx.lockOffer(input.itemId);
      if (input.parentOrderId) {
        const parent = await tx.parentOrder(input.parentOrderId);
        if (!canReorder(parent.order, parent.productId, offer.productId)) {
          throw new BadRequestException("같은 품목의 실패한 주문만 재발주할 수 있습니다.");
        }
      }
      const order = decideOrder(offer, input);
      if (order.status === "ACCEPTED") await tx.deductStock(offer, order);
      await tx.save(order, requestKey, fingerprint, pharmacyMemberId);
      return order;
    });
  }
}
