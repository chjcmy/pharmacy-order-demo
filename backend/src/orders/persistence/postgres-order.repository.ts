import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { DataSource, type QueryRunner } from "typeorm";
import type { CompanyOrderReturn, OrderDetail, OrderReturn, PharmacyInventory, SupplierOfferComparison } from "../../common/contracts";
import { query } from "../../database/query";
import { inTransaction } from "../../database/transaction";
import { PostgresInventoryRepository } from "../../inventory/shared/persistence/postgres-inventory.repository";
import { SupplierOfferStockUnitEntity } from "../../inventory/shared/persistence/supplier-offer-stock-unit.entity";
import type { OrderLifecycleTransaction, OrderRepository, OrderTransaction } from "../application/orders.service";
import { OrderRecord } from "../order-placement/persistence/order-record.entity";
import { OrderPaymentEntity } from "../payment/persistence/order-payment.entity";
import { refundAcceptedPayment } from "../payment/toss-test.gateway";
import { PharmacyStockRecord } from "../pharmacy-inventory/persistence/pharmacy-stock-record.entity";

const companyOrders = `
  FROM orders o
  JOIN supplier_offers offer ON offer.id = o.offer_id
  JOIN suppliers supplier ON supplier.id = offer.supplier_id
  WHERE supplier.pharmaceutical_company_id = $1 AND o.document->>'status' = 'ACCEPTED'
`;

const returnColumns = `
  r.id, r.order_id AS "orderId", r.quantity, r.reason,
  r.requested_at AS "requestedAt", r.carrier, r.pickup_date::text AS "pickupDate",
  r.pickup_reference AS "pickupReference", r.picked_up_at AS "pickedUpAt"
`;

const companyReturnOrders = `
  JOIN orders o ON o.id = r.order_id
  JOIN supplier_offers offer ON offer.id = o.offer_id
  JOIN suppliers supplier ON supplier.id = offer.supplier_id
`;

@Injectable()
export class PostgresOrderRepository implements OrderRepository {
  constructor(
    private readonly db: DataSource,
    @Inject(PostgresInventoryRepository) private readonly inventory: PostgresInventoryRepository,
  ) {}

  async orders(memberId: string) {
    const orders = await this.db.getRepository(OrderRecord).find({
      select: { document: true },
      where: { pharmacyMemberId: memberId },
      order: { sequence: "DESC" },
      take: 100,
    });
    return orders.map(({ document }) => document);
  }

  async recentOrders() {
    const orders = await this.db.getRepository(OrderRecord).find({
      select: { document: true },
      order: { sequence: "DESC" },
      take: 100,
    });
    return orders.map(({ document }) => document);
  }

  async order(id: string, memberId: string) {
    return (await this.findOrder(id, memberId, this.db)).document;
  }

  async companyOrders(companyId: string) {
    const { rows } = await query<{ order: OrderDetail; specification: string }>(this.db, `
      SELECT o.document AS "order", (
        SELECT p.specification FROM products p WHERE p.id = offer.product_id
      ) AS specification
      ${companyOrders}
      ORDER BY (o.document->>'shippedAt' IS NOT NULL), o.sequence DESC
    `, [companyId]);
    return rows.map(({ order, specification }) => ({ ...order, specification }));
  }

  transactLifecycle<T>(work: (tx: OrderLifecycleTransaction) => Promise<T>): Promise<T> {
    return inTransaction(this.db, (client) => work({
      lockPharmacyOrder: (memberId, orderId) => this.lockPharmacyOrder(client, memberId, orderId),
      lockCompanyOrder: (companyId, orderId) => this.lockCompanyOrder(client, companyId, orderId),
      refundOrderPayment: async (orderId) => {
        const paymentRepository = client.manager.getRepository(OrderPaymentEntity);
        const payment = await paymentRepository.findOne({
          where: { orderId },
          lock: { mode: "pessimistic_write" },
        });
        if (!payment || payment.status === "REFUNDED") return;
        if (payment.status !== "PAID" || !payment.paymentKey) {
          throw new ConflictException("발주에 연결된 결제 상태를 확인해 주세요.");
        }
        await refundAcceptedPayment(payment.id, payment.paymentKey, Number(payment.amount));
        await paymentRepository.update(payment.id, { status: "REFUNDED" });
      },
      restoreStock: async (order, at) => {
        const offer = await this.inventory.findOffer(order.itemId, client);
        await client.manager.getRepository(SupplierOfferStockUnitEntity).insert(
          Array.from({ length: order.quantity }, () => ({ offerId: offer.id })),
        );
        await this.inventory.changeStock(client, offer, offer.stock + order.quantity, `ORDER_CANCEL:${order.id}`, at);
      },
      updateOrder: (order) => this.updateOrder(client, order),
    }));
  }

  private async lockPharmacyOrder(client: QueryRunner, memberId: string, orderId: string) {
    const { rows: [row] } = await query<{ document: OrderDetail }>(client, `
      SELECT document FROM orders WHERE id = $1 AND pharmacy_member_id = $2 FOR UPDATE
    `, [orderId, memberId]);
    if (!row) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return row.document;
  }

  private async lockCompanyOrder(client: QueryRunner, companyId: string, orderId: string) {
    const { rows: [row] } = await query<{ document: OrderDetail }>(client, `
      SELECT o.document ${companyOrders} AND o.id = $2 FOR UPDATE OF o
    `, [companyId, orderId]);
    if (!row) throw new NotFoundException("공급처의 접수 주문을 찾지 못했습니다.");
    return row.document;
  }

  private async updateOrder(client: QueryRunner, order: OrderDetail) {
    await client.manager.getRepository(OrderRecord).update(order.id, { document: order });
  }

  async pharmacyInventory(memberId: string, orderId?: string): Promise<PharmacyInventory> {
    const [items, ownership] = await Promise.all([
      query<PharmacyInventory["items"][number]>(this.db, `
        SELECT product.id AS "productId", product.name, product.specification, balance.stock
        FROM pharmacy_inventory balance
        JOIN products product ON product.id = balance.product_id
        WHERE balance.member_id = $1
        ORDER BY product.name, product.specification, product.id
      `, [memberId]),
      orderId ? query<{ ownsOrder: boolean; orderWithoutOwner: boolean }>(this.db, `
        SELECT (pharmacy_member_id IS NOT DISTINCT FROM $2::uuid) AS "ownsOrder",
               (pharmacy_member_id IS NULL) AS "orderWithoutOwner"
        FROM orders WHERE id = $1 AND pharmacy_member_id = $2
      `, [orderId, memberId]) : null,
    ]);
    const order = ownership?.rows[0];
    return {
      items: items.rows,
      ownsOrder: order?.ownsOrder ?? false,
      orderWithoutOwner: order?.orderWithoutOwner ?? false,
    };
  }

  async receivePharmacyOrder(memberId: string, orderId: string) {
    return inTransaction(this.db, async (client) => {
      const { rows: [row] } = await query<{ document: OrderDetail; productId: string }>(client, `
        SELECT o.document, offer.product_id AS "productId"
        FROM orders o JOIN supplier_offers offer ON offer.id = o.offer_id
        WHERE o.id = $1 AND o.pharmacy_member_id = $2
        FOR UPDATE OF o
      `, [orderId, memberId]);
      if (!row) throw new NotFoundException("약국의 발주를 찾지 못했습니다.");
      if (row.document.cancellation) throw new ConflictException("취소를 신청한 주문은 약국에 입고할 수 없습니다.");
      if (row.document.status !== "ACCEPTED" || !row.document.shippedAt) {
        throw new ConflictException("출고가 완료된 주문만 도착 처리할 수 있습니다.");
      }
      if (row.document.receivedAt) return row.document;

      const order = { ...row.document, receivedAt: new Date().toISOString() };
      await client.query(`
        INSERT INTO pharmacy_inventory (member_id, product_id, stock) VALUES ($1, $2, $3)
        ON CONFLICT (member_id, product_id) DO UPDATE
        SET stock = pharmacy_inventory.stock + EXCLUDED.stock
      `, [memberId, row.productId, order.quantity]);
      await this.updateOrder(client, order);
      return order;
    });
  }

  async pharmacyReturns(memberId: string, orderId: string) {
    const { rows } = await query<OrderReturn>(this.db, `
      SELECT ${returnColumns}
      FROM order_returns r JOIN orders o ON o.id = r.order_id
      WHERE r.order_id = $1 AND o.pharmacy_member_id = $2
      ORDER BY r.requested_at DESC, r.id
    `, [orderId, memberId]);
    return rows;
  }

  async requestReturn(memberId: string, input: { orderId: string; requestKey: string; quantity: number; reason: string }) {
    return inTransaction(this.db, async (client) => {
      const { orderId, requestKey, quantity, reason } = input;
      const { rows: [order] } = await query<{ document: OrderDetail; companyId: string | null }>(client, `
        SELECT o.document, supplier.pharmaceutical_company_id AS "companyId"
        FROM orders o
        JOIN supplier_offers offer ON offer.id = o.offer_id
        JOIN suppliers supplier ON supplier.id = offer.supplier_id
        WHERE o.id = $1 AND o.pharmacy_member_id = $2
        FOR UPDATE OF o
      `, [orderId, memberId]);
      if (!order) throw new NotFoundException("주문을 찾을 수 없습니다.");
      if (order.document.status !== "ACCEPTED" || !order.document.receivedAt) {
        throw new ConflictException("도착을 확인한 주문에서 반품을 신청할 수 있습니다.");
      }
      const { rows: [existing] } = await query<OrderReturn>(client, `
        SELECT ${returnColumns} FROM order_returns r WHERE r.order_id = $1 AND r.request_key = $2
      `, [orderId, requestKey]);
      if (existing) {
        if (existing.quantity !== quantity || existing.reason !== reason) {
          throw new ConflictException("같은 요청 번호로 다른 반품을 신청할 수 없습니다.");
        }
        return existing;
      }
      if (!order.companyId) throw new ConflictException("반품을 접수할 공급처 계정이 연결되어 있지 않습니다.");
      const { rows: [total] } = await query<{ quantity: number }>(client, `
        SELECT COALESCE(SUM(quantity), 0)::integer AS quantity FROM order_returns WHERE order_id = $1
      `, [orderId]);
      if (total.quantity + quantity > order.document.quantity) {
        throw new ConflictException("반품 신청 수량이 이 주문에서 받은 수량을 초과합니다.");
      }
      const { rows: [created] } = await query<OrderReturn>(client, `
        INSERT INTO order_returns AS r (id, order_id, request_key, quantity, reason)
        VALUES ($1, $2, $3, $4, $5) RETURNING ${returnColumns}
      `, [randomUUID(), orderId, requestKey, quantity, reason]);
      return created;
    });
  }

  async companyReturns(companyId: string) {
    const { rows } = await query<CompanyOrderReturn>(this.db, `
      SELECT ${returnColumns},
             o.document->>'itemName' AS "itemName", p.specification,
             member.pharmacy_name AS "pharmacyName", member.pharmacy_address AS "pharmacyAddress"
      FROM order_returns r
      ${companyReturnOrders}
      JOIN products p ON p.id = offer.product_id
      JOIN members member ON member.id = o.pharmacy_member_id
      WHERE supplier.pharmaceutical_company_id = $1
      ORDER BY (r.picked_up_at IS NOT NULL), r.requested_at DESC, r.id
    `, [companyId]);
    return rows;
  }

  async scheduleReturnPickup(companyId: string, input: {
    returnId: string; carrier: string; pickupDate: string; pickupReference?: string;
  }) {
    const { returnId, carrier, pickupDate, pickupReference } = input;
    const { rows: [scheduled] } = await query<OrderReturn>(this.db, `
      UPDATE order_returns r
      SET carrier = $3, pickup_date = $4, pickup_reference = $5
      WHERE r.id = (
        SELECT r.id FROM order_returns r ${companyReturnOrders}
        WHERE r.id = $2 AND supplier.pharmaceutical_company_id = $1
      )
      AND r.picked_up_at IS NULL
      RETURNING ${returnColumns}
    `, [companyId, returnId, carrier, pickupDate, pickupReference ?? null]);
    if (!scheduled) throw new NotFoundException("수거 일정을 변경할 수 있는 반품 요청을 찾지 못했습니다.");
    return scheduled;
  }

  async confirmReturnPickup(companyId: string, returnId: string) {
    return inTransaction(this.db, async (client) => {
      const { rows: [pickup] } = await query<OrderReturn & { memberId: string; productId: string }>(client, `
        SELECT ${returnColumns}, o.pharmacy_member_id AS "memberId", offer.product_id AS "productId"
        FROM order_returns r ${companyReturnOrders}
        WHERE r.id = $2 AND supplier.pharmaceutical_company_id = $1
        FOR UPDATE OF r
      `, [companyId, returnId]);
      if (!pickup) throw new NotFoundException("반품 요청을 찾지 못했습니다.");
      if (!pickup.carrier) throw new ConflictException("수거 배송사와 예정일을 먼저 등록해 주세요.");
      if (!pickup.pickedUpAt) {
        const stock = await query(client, `
          UPDATE pharmacy_inventory SET stock = stock - $3
          WHERE member_id = $1 AND product_id = $2 AND stock >= $3
        `, [pickup.memberId, pickup.productId, pickup.quantity]);
        if (stock.rowCount !== 1) throw new ConflictException("약국 재고가 반품 수량보다 적습니다. 실제 재고를 확인해 주세요.");
        await client.query("UPDATE order_returns SET picked_up_at = now() WHERE id = $1", [returnId]);
      }
      const { rows: [confirmed] } = await query<OrderReturn>(
        client,
        `SELECT ${returnColumns} FROM order_returns r WHERE r.id = $1`, [returnId],
      );
      return confirmed;
    });
  }

  async updatePharmacyStock(memberId: string, productId: string, expectedStock: number, stock: number) {
    const { affected } = await this.db.getRepository(PharmacyStockRecord).update(
      { memberId, productId, stock: expectedStock },
      { stock },
    );
    if (affected !== 1) throw new ConflictException("재고가 변경되었습니다. 현재 수량을 다시 확인해 주세요.");
    return { stock };
  }

  async supplierOffers(id: string, memberId: string): Promise<SupplierOfferComparison[]> {
    const { rows } = await query<SupplierOfferComparison>(
      this.db,
      `SELECT candidate.id, product.name, product.specification, supplier.name AS supplier,
              candidate.stock, candidate.updated_at AS "updatedAt", candidate.sales_paused AS "salesPaused",
              candidate.unit_price_krw AS "unitPriceKrw",
              candidate.id = original.id AS "isOriginalOffer",
              (NOT candidate.sales_paused AND candidate.stock >= (o.document->>'quantity')::integer) AS "canFulfill"
       FROM orders o
       JOIN supplier_offers original ON original.id = o.offer_id
       JOIN supplier_offers candidate ON candidate.product_id = original.product_id
       JOIN products product ON product.id = candidate.product_id
       JOIN suppliers supplier ON supplier.id = candidate.supplier_id
       WHERE o.id = $1 AND o.pharmacy_member_id = $2
       ORDER BY "isOriginalOffer" DESC, "canFulfill" DESC, supplier.name, candidate.id`,
      [id, memberId],
    );
    if (rows.length === 0) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return rows;
  }

  private async findOrder(id: string, memberId: string, connection: DataSource | QueryRunner) {
    const { rows: [row] } = await query<{ document: OrderDetail; productId: string }>(
      connection,
      `SELECT o.document, offer.product_id AS "productId"
       FROM orders o JOIN supplier_offers offer ON offer.id = o.offer_id
       WHERE o.id = $1 AND o.pharmacy_member_id = $2`,
      [id, memberId],
    );
    if (!row) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return row;
  }

  transact<T>(requestKey: string, work: (tx: OrderTransaction) => Promise<T>): Promise<T> {
    return inTransaction(this.db, client => this.withOrderTransaction(client, requestKey, work));
  }

  async withOrderTransaction<T>(client: QueryRunner, requestKey: string, work: (tx: OrderTransaction) => Promise<T>): Promise<T> {
      await client.query("SELECT pg_advisory_xact_lock(414002, hashtext($1))", [requestKey]);
      return work({
        findByRequestKey: async (key) => {
          const row = await client.manager.getRepository(OrderRecord).findOne({
            select: { fingerprint: true, document: true },
            where: { requestKey: key },
          });
          return row ?? undefined;
        },
        lockOffer: (id) => this.inventory.findOffer(id, client),
        parentOrder: async (id, memberId) => {
          const row = await this.findOrder(id, memberId, client);
          return { order: row.document, productId: row.productId };
        },
        deductStock: (offer, order) => this.inventory.changeStock(
          client, offer, offer.stock - order.quantity, `ORDER:${order.id}`, order.processedAt,
        ),
        save: async (order, key, fingerprint, pharmacyMemberId) => {
          await client.manager.getRepository(OrderRecord).insert({
            id: order.id,
            requestKey: key,
            fingerprint,
            document: order,
            offerId: order.itemId,
            pharmacyMemberId,
          });
        },
      });

  }
}
