import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import type { CompanyOrderReturn, Inventory, Order, OrderDetail, OrderReturn, PharmacyInventory, SupplierOfferComparison } from "../../common/contracts";
import { canReorder, decideOrder, type OrderInput } from "../order-placement/domain/order-decision";

export const ORDERS_USE_CASES = Symbol("ORDERS_USE_CASES");
export const ORDER_REPOSITORY = Symbol("ORDER_REPOSITORY");

type Result<T> = T | Promise<T>;

export interface OrderQueries {
  orders(memberId: string): Result<Order[]>;
  order(id: string, memberId: string): Result<OrderDetail>;
  supplierOffers(id: string, memberId: string): Result<SupplierOfferComparison[]>;
}

export interface OrderPlacementUseCases extends OrderQueries {
  createOrder(input: OrderInput, requestKey: string, pharmacyMemberId: string): Result<OrderDetail>;
}

type ReturnRequest = { orderId: string; requestKey: string; quantity: number; reason: string };
type ReturnPickup = { returnId: string; carrier: string; pickupDate: string; pickupReference?: string };

interface OrderManagement {
  recentOrders(): Promise<OrderDetail[]>;
  companyOrders(companyId: string): Promise<(OrderDetail & { specification: string })[]>;
  receivePharmacyOrder(memberId: string, orderId: string): Promise<OrderDetail>;
  pharmacyReturns(memberId: string, orderId: string): Promise<OrderReturn[]>;
  requestReturn(memberId: string, input: ReturnRequest): Promise<OrderReturn>;
  companyReturns(companyId: string): Promise<CompanyOrderReturn[]>;
  scheduleReturnPickup(companyId: string, input: ReturnPickup): Promise<OrderReturn>;
  confirmReturnPickup(companyId: string, returnId: string): Promise<OrderReturn>;
  pharmacyInventory(memberId: string, orderId?: string): Promise<PharmacyInventory>;
  updatePharmacyStock(memberId: string, productId: string, expectedStock: number, stock: number): Promise<{ stock: number }>;
}

export interface OrdersUseCases extends OrderPlacementUseCases, OrderManagement {
  shipCompanyOrder(companyId: string, orderId: string): Result<{ shippedAt: string }>;
  cancelPharmacyOrder(memberId: string, orderId: string, reason: string): Result<OrderDetail>;
  cancelCompanyOrder(companyId: string, orderId: string, reason: string): Result<OrderDetail>;
  updateCompanyReturnShipment(companyId: string, orderId: string, action: "dispatch" | "receive"): Result<OrderDetail>;
}

export type OrderOffer = Inventory & { productId: string };

export interface OrderTransaction {
  findByRequestKey(key: string): Promise<{ fingerprint: string; document: OrderDetail } | undefined>;
  lockOffer(id: string): Promise<OrderOffer>;
  parentOrder(id: string, memberId: string): Promise<{ order: OrderDetail; productId: string }>;
  deductStock(offer: OrderOffer, order: OrderDetail): Promise<void>;
  save(order: OrderDetail, requestKey: string, fingerprint: string, pharmacyMemberId: string): Promise<void>;
}

export interface OrderRepository extends OrderQueries, OrderManagement {
  transact<T>(requestKey: string, work: (tx: OrderTransaction) => Promise<T>): Promise<T>;
  transactLifecycle<T>(work: (tx: OrderLifecycleTransaction) => Promise<T>): Promise<T>;
}

export interface OrderLifecycleTransaction {
  lockPharmacyOrder(memberId: string, orderId: string): Promise<OrderDetail>;
  lockCompanyOrder(companyId: string, orderId: string): Promise<OrderDetail>;
  refundOrderPayment(orderId: string): Promise<void>;
  restoreStock(order: OrderDetail, at: string): Promise<void>;
  updateOrder(order: OrderDetail): Promise<void>;
}

@Injectable()
export class OrdersService implements OrdersUseCases {
  constructor(@Inject(ORDER_REPOSITORY) private readonly repository: OrderRepository) {}

  orders(memberId: string) {
    return this.repository.orders(memberId);
  }

  order(id: string, memberId: string) {
    return this.repository.order(id, memberId);
  }

  supplierOffers(id: string, memberId: string) {
    return this.repository.supplierOffers(id, memberId);
  }

  recentOrders() {
    return this.repository.recentOrders();
  }

  companyOrders(companyId: string) {
    return this.repository.companyOrders(companyId);
  }

  receivePharmacyOrder(memberId: string, orderId: string) {
    return this.repository.receivePharmacyOrder(memberId, orderId);
  }

  pharmacyReturns(memberId: string, orderId: string) {
    return this.repository.pharmacyReturns(memberId, orderId);
  }

  requestReturn(memberId: string, input: ReturnRequest) {
    return this.repository.requestReturn(memberId, input);
  }

  companyReturns(companyId: string) {
    return this.repository.companyReturns(companyId);
  }

  scheduleReturnPickup(companyId: string, input: ReturnPickup) {
    return this.repository.scheduleReturnPickup(companyId, input);
  }

  confirmReturnPickup(companyId: string, returnId: string) {
    return this.repository.confirmReturnPickup(companyId, returnId);
  }

  pharmacyInventory(memberId: string, orderId?: string) {
    return this.repository.pharmacyInventory(memberId, orderId);
  }

  updatePharmacyStock(memberId: string, productId: string, expectedStock: number, stock: number) {
    return this.repository.updatePharmacyStock(memberId, productId, expectedStock, stock);
  }

  async createOrder(input: OrderInput, requestKey: string, pharmacyMemberId: string): Promise<OrderDetail> {
    return this.repository.transact(requestKey, tx => this.placeInTransaction(tx, input, requestKey, pharmacyMemberId));
  }

  async placeInTransaction(tx: OrderTransaction, input: OrderInput, requestKey: string, pharmacyMemberId: string): Promise<OrderDetail> {
    if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 10000) {
      throw new BadRequestException("발주 수량은 1~10,000 사이의 정수여야 합니다.");
    }
    const fingerprint = JSON.stringify([
      input.itemId, input.quantity, input.parentOrderId ?? null, pharmacyMemberId,
      ...(input.expectedUnitPriceKrw === undefined ? [] : [input.expectedUnitPriceKrw]),
    ]);

    const existing = await tx.findByRequestKey(requestKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ConflictException("같은 요청 키로 다른 주문을 보낼 수 없습니다.");
      }
      return existing.document;
    }

    const offer = await tx.lockOffer(input.itemId);
    if (offer.salesPaused) throw new ConflictException("공급처가 이 판매 품목을 일시 품절로 표시했습니다.");
    const unitPriceKrw = offer.unitPriceKrw ?? null;
    if (unitPriceKrw !== (input.expectedUnitPriceKrw ?? null)) {
      throw new ConflictException({
        message: "판매가가 변경됐어요. 새 금액을 확인하고 다시 발주해 주세요.",
        code: "OFFER_PRICE_CHANGED",
        unitPriceKrw,
      });
    }
    if (input.parentOrderId) {
      const parent = await tx.parentOrder(input.parentOrderId, pharmacyMemberId);
      if (!canReorder(parent.order, parent.productId, offer.productId)) {
        throw new BadRequestException("같은 품목의 실패한 주문만 재발주할 수 있습니다.");
      }
    }
    const order = decideOrder(offer, input);
    if (order.status === "ACCEPTED") {
      if (unitPriceKrw !== null) {
        order.unitPriceKrw = unitPriceKrw;
        order.totalAmountKrw = unitPriceKrw * order.quantity;
      }
      await tx.deductStock(offer, order);
    }
    await tx.save(order, requestKey, fingerprint, pharmacyMemberId);
    return order;

  }

  shipCompanyOrder(companyId: string, orderId: string) {
    return this.repository.transactLifecycle(async (tx) => {
      const order = await tx.lockCompanyOrder(companyId, orderId);
      if (order.cancellation) throw new ConflictException("취소를 신청한 주문은 출고할 수 없습니다.");
      if (order.shippedAt) return { shippedAt: order.shippedAt };

      const shippedAt = new Date().toISOString();
      await tx.updateOrder({ ...order, shippedAt });
      return { shippedAt };
    });
  }

  cancelPharmacyOrder(memberId: string, orderId: string, reason: string) {
    return this.repository.transactLifecycle(async (tx) => {
      const order = await tx.lockPharmacyOrder(memberId, orderId);
      if (order.cancellation) return order;
      if (order.status !== "ACCEPTED" || order.receivedAt) {
        throw new ConflictException("접수되었고 아직 도착하지 않은 주문만 취소할 수 있습니다.");
      }

      return this.recordCancellation(tx, order, reason);
    });
  }

  cancelCompanyOrder(companyId: string, orderId: string, reason: string) {
    return this.repository.transactLifecycle(async (tx) => {
      const order = await tx.lockCompanyOrder(companyId, orderId);
      if (order.cancellation?.status === "CANCELLED") return order;
      if (order.shippedAt || order.receivedAt || order.cancellation) {
        throw new ConflictException("출고 대기 중인 주문만 제약사에서 취소할 수 있습니다.");
      }
      return this.recordCancellation(tx, order, reason, "COMPANY");
    });
  }

  private async recordCancellation(tx: OrderLifecycleTransaction, order: OrderDetail, reason: string, requestedBy?: "COMPANY") {
    const now = new Date().toISOString();
    const updated: OrderDetail = { ...order, cancellation: {
      status: order.shippedAt ? "RETURN_REQUESTED" : "CANCELLED",
      reason,
      ...(requestedBy && { requestedBy }),
      requestedAt: now,
      updatedAt: now,
    } };
    if (!order.shippedAt) {
      await tx.refundOrderPayment(order.id);
      await tx.restoreStock(order, now);
    }
    await tx.updateOrder(updated);
    return updated;
  }

  updateCompanyReturnShipment(companyId: string, orderId: string, action: "dispatch" | "receive") {
    return this.repository.transactLifecycle(async (tx) => {
      const order = await tx.lockCompanyOrder(companyId, orderId);
      const cancellation = order.cancellation;
      if (!cancellation || cancellation.status === "CANCELLED") {
        throw new ConflictException("택배사 회송을 요청한 주문만 처리할 수 있습니다.");
      }
      if (cancellation.status === "REFUND_PENDING" ||
          (action === "dispatch" && cancellation.status === "RETURNING")) return order;
      if (action === "receive" && cancellation.status !== "RETURNING") {
        throw new ConflictException("택배사 회송 접수를 먼저 기록해 주세요.");
      }

      const now = new Date().toISOString();
      const updated: OrderDetail = { ...order, cancellation: {
        ...cancellation,
        status: action === "dispatch" ? "RETURNING" : "REFUND_PENDING",
        ...(action === "dispatch" ? { returningAt: now } : {}),
        updatedAt: now,
      } };
      await tx.updateOrder(updated);
      return updated;
    });
  }
}
