import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Pool, PoolClient } from "pg";
import type { OrderDetail, PharmacyInventory, SupplierOfferComparison } from "../../common/contracts";
import { POSTGRES_POOL } from "../../database/postgres-pool";
import { inTransaction } from "../../database/transaction";
import { PostgresInventoryRepository } from "../../inventory/infrastructure/postgres-inventory.repository";
import type { OrderRepository, OrderTransaction } from "../application/orders.service";

const companyOrders = `
  FROM orders o
  JOIN supplier_offers offer ON offer.id = o.offer_id
  JOIN suppliers supplier ON supplier.id = offer.supplier_id
  WHERE supplier.pharmaceutical_company_id = $1 AND o.document->>'status' = 'ACCEPTED'
`;

@Injectable()
export class PostgresOrderRepository implements OrderRepository {
  constructor(
    @Inject(POSTGRES_POOL) private readonly pool: Pool,
    @Inject(PostgresInventoryRepository) private readonly inventory: PostgresInventoryRepository,
  ) {}

  async orders() {
    const { rows } = await this.pool.query<{ document: OrderDetail }>(
      "SELECT document FROM orders ORDER BY sequence DESC LIMIT 100",
    );
    return rows.map(({ document }) => document);
  }

  async order(id: string) {
    return (await this.findOrder(id, this.pool)).document;
  }

  async companyOrders(companyId: string) {
    const { rows } = await this.pool.query<{ order: OrderDetail; specification: string }>(`
      SELECT o.document AS "order", (
        SELECT p.specification FROM products p WHERE p.id = offer.product_id
      ) AS specification
      ${companyOrders}
      ORDER BY (o.document->>'shippedAt' IS NOT NULL), o.sequence DESC
    `, [companyId]);
    return rows.map(({ order, specification }) => ({ ...order, specification }));
  }

  async shipCompanyOrder(companyId: string, orderId: string) {
    const { rows: [result] } = await this.pool.query<{ shippedAt: string }>(`
      UPDATE orders AS target
      SET document = jsonb_set(target.document, '{shippedAt}',
        COALESCE(target.document->'shippedAt', to_jsonb($3::text)))
      WHERE target.id = (SELECT o.id ${companyOrders} AND o.id = $2)
      RETURNING target.document->>'shippedAt' AS "shippedAt"
    `, [companyId, orderId, new Date().toISOString()]);
    if (!result) throw new NotFoundException("출고할 수 있는 주문을 찾지 못했습니다.");
    return result;
  }

  async pharmacyInventory(memberId: string, orderId?: string): Promise<PharmacyInventory> {
    const [items, ownership] = await Promise.all([
      this.pool.query<PharmacyInventory["items"][number]>(`
        SELECT product.id AS "productId", product.name, product.specification, balance.stock
        FROM pharmacy_inventory balance
        JOIN products product ON product.id = balance.product_id
        WHERE balance.member_id = $1
        ORDER BY product.name, product.specification, product.id
      `, [memberId]),
      orderId ? this.pool.query<{ ownsOrder: boolean; orderWithoutOwner: boolean }>(`
        SELECT (pharmacy_member_id IS NOT DISTINCT FROM $2::uuid) AS "ownsOrder",
               (pharmacy_member_id IS NULL) AS "orderWithoutOwner"
        FROM orders WHERE id = $1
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
    return inTransaction(this.pool, async (client) => {
      const { rows: [row] } = await client.query<{ document: OrderDetail; productId: string }>(`
        SELECT o.document, offer.product_id AS "productId"
        FROM orders o JOIN supplier_offers offer ON offer.id = o.offer_id
        WHERE o.id = $1 AND o.pharmacy_member_id = $2
        FOR UPDATE OF o
      `, [orderId, memberId]);
      if (!row) throw new NotFoundException("약국의 발주를 찾지 못했습니다.");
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
      await client.query("UPDATE orders SET document = $2 WHERE id = $1", [orderId, order]);
      return order;
    });
  }

  async updatePharmacyStock(memberId: string, productId: string, expectedStock: number, stock: number) {
    const { rowCount } = await this.pool.query(`
      UPDATE pharmacy_inventory SET stock = $4
      WHERE member_id = $1 AND product_id = $2 AND stock = $3
    `, [memberId, productId, expectedStock, stock]);
    if (rowCount !== 1) throw new ConflictException("재고가 변경되었습니다. 현재 수량을 다시 확인해 주세요.");
    return { stock };
  }

  async supplierOffers(id: string): Promise<SupplierOfferComparison[]> {
    const { rows } = await this.pool.query<SupplierOfferComparison>(
      `SELECT candidate.id, product.name, product.specification, supplier.name AS supplier,
              candidate.stock, candidate.updated_at AS "updatedAt",
              candidate.id = original.id AS "isOriginalOffer",
              candidate.stock >= (o.document->>'quantity')::integer AS "canFulfill"
       FROM orders o
       JOIN supplier_offers original ON original.id = o.offer_id
       JOIN supplier_offers candidate ON candidate.product_id = original.product_id
       JOIN products product ON product.id = candidate.product_id
       JOIN suppliers supplier ON supplier.id = candidate.supplier_id
       WHERE o.id = $1
       ORDER BY "isOriginalOffer" DESC, "canFulfill" DESC, supplier.name, candidate.id`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return rows;
  }

  private async findOrder(id: string, connection: Pool | PoolClient) {
    const { rows: [row] } = await connection.query<{ document: OrderDetail; productId: string }>(
      `SELECT o.document, offer.product_id AS "productId"
       FROM orders o JOIN supplier_offers offer ON offer.id = o.offer_id WHERE o.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return row;
  }

  transact<T>(requestKey: string, work: (tx: OrderTransaction) => Promise<T>): Promise<T> {
    return inTransaction(this.pool, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(414002, hashtext($1))", [requestKey]);
      return work({
        findByRequestKey: async (key) => {
          const { rows } = await client.query<{ fingerprint: string; document: OrderDetail }>(
            'SELECT fingerprint, document FROM orders WHERE "requestKey" = $1', [key],
          );
          return rows[0];
        },
        lockOffer: (id) => this.inventory.findOffer(id, client),
        parentOrder: async (id) => {
          const row = await this.findOrder(id, client);
          return { order: row.document, productId: row.productId };
        },
        deductStock: (offer, order) => this.inventory.changeStock(
          client, offer, offer.stock - order.quantity, `ORDER:${order.id}`, order.processedAt,
        ),
        save: async (order, key, fingerprint, pharmacyMemberId) => {
          await client.query(
            'INSERT INTO orders (id, "requestKey", fingerprint, document, offer_id, pharmacy_member_id) VALUES ($1,$2,$3,$4,$5,$6)',
            [order.id, key, fingerprint, order, order.itemId, pharmacyMemberId ?? null],
          );
        },
      });
    });
  }
}
