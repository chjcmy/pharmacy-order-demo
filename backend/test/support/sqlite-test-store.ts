import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { Inventory, Order, OrderDetail } from "../../src/common/contracts";
import { decideOrder } from "../../src/orders/order-placement/domain/order-decision";
import type { OrderPlacementUseCases } from "../../src/orders/application/orders.service";
import type { InventoryUseCases } from "../../src/inventory/supplier-inventory/application/inventory-use-cases";

export class SqliteTestStore implements OrderPlacementUseCases, InventoryUseCases {
  private readonly db: DatabaseSync;
  constructor(path = process.env.DATABASE_PATH || "./data/pharmacy.sqlite") {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS inventory (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, specification TEXT NOT NULL,
        supplier TEXT NOT NULL, stock INTEGER NOT NULL CHECK(stock >= 0), updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY, requestKey TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL, document TEXT NOT NULL, member_id TEXT
      );
      CREATE TABLE IF NOT EXISTS inventory_changes (
        id TEXT PRIMARY KEY, itemId TEXT NOT NULL, beforeStock INTEGER NOT NULL,
        afterStock INTEGER NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL
      );
    `);
    const insert = this.db.prepare(
      "INSERT OR IGNORE INTO inventory VALUES (?, ?, ?, ?, ?, ?)",
    );
    const now = new Date().toISOString();
    insert.run(
      "item-001",
      "데모 케어정",
      "100정 / 병 · 가상 품목",
      "온유메디컬",
      2,
      now,
    );
    insert.run(
      "item-002",
      "데모 밸런스캡슐",
      "30캡슐 / 상자 · 가상 품목",
      "새봄팜",
      18,
      now,
    );
    insert.run(
      "item-003",
      "데모 클린밴드",
      "20매 / 상자 · 가상 품목",
      "온유메디컬",
      24,
      now,
    );
  }
  close() {
    this.db.close();
  }
  inventories(): Inventory[] {
    return this.db
      .prepare("SELECT * FROM inventory ORDER BY id")
      .all() as unknown as Inventory[];
  }
  inventory(id: string): Inventory {
    const item = this.db.prepare("SELECT * FROM inventory WHERE id=?").get(id);
    if (!item) throw new NotFoundException("품목을 찾을 수 없습니다.");
    return item as unknown as Inventory;
  }
  orders(memberId = "test-pharmacy"): Order[] {
    return this.db
      .prepare("SELECT document FROM orders WHERE member_id IS ? ORDER BY rowid DESC LIMIT 100")
      .all(memberId)
      .map((row) => JSON.parse(String(row.document)) as OrderDetail);
  }
  order(id: string, memberId = "test-pharmacy"): OrderDetail {
    const row = this.db
      .prepare("SELECT document FROM orders WHERE id=? AND member_id IS ?")
      .get(id, memberId);
    if (!row) throw new NotFoundException("주문을 찾을 수 없습니다.");
    return JSON.parse(String(row.document));
  }
  supplierOffers(id: string, memberId = "test-pharmacy") {
    const order = this.order(id, memberId);
    const original = this.inventory(order.itemId);
    return this.inventories()
      .filter((offer) => offer.name === original.name && offer.specification === original.specification)
      .map((offer) => ({
        ...offer,
        isOriginalOffer: offer.id === original.id,
        canFulfill: offer.stock >= order.quantity,
      }));
  }
  createOrder(
    input: { itemId: string; quantity: number; parentOrderId?: string },
    requestKey: string,
    memberId = "test-pharmacy",
  ): OrderDetail {
    if (
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 10000
    ) {
      throw new BadRequestException(
        "발주 수량은 1~10,000 사이의 정수여야 합니다.",
      );
    }
    const fingerprint = JSON.stringify([
      input.itemId,
      input.quantity,
      input.parentOrderId || null,
      memberId,
    ]);
    return this.transaction(() => {
      const existing = this.db
        .prepare("SELECT fingerprint, document FROM orders WHERE requestKey=?")
        .get(requestKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw new ConflictException(
            "같은 요청 키로 다른 주문을 보낼 수 없습니다.",
          );
        return JSON.parse(String(existing.document)) as OrderDetail;
      }
      const item = this.inventory(input.itemId);
      if (input.parentOrderId) {
        const parent = this.order(input.parentOrderId, memberId);
        if (parent.itemId !== input.itemId || parent.status !== "FAILED") {
          throw new BadRequestException(
            "같은 품목의 실패한 주문만 재발주할 수 있습니다.",
          );
        }
      }
      const order = decideOrder(item, input);
      const at = order.processedAt;
      const failed = order.status === "FAILED";
      if (!failed)
        this.changeStock(
          item,
          item.stock - input.quantity,
          `ORDER:${order.id}`,
          at,
        );
      this.db
        .prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?)")
        .run(order.id, requestKey, fingerprint, JSON.stringify(order), memberId);
      return order;
    });
  }
  setDemoStock(itemId: string, stock: number): Inventory {
    if (!Number.isSafeInteger(stock) || stock < 0 || stock > 10000)
      throw new BadRequestException("재고 값이 올바르지 않습니다.");
    return this.transaction(() => {
      const item = this.inventory(itemId);
      this.changeStock(item, stock, "DEMO_STOCK_SET", new Date().toISOString());
      return this.inventory(itemId);
    });
  }
  private changeStock(
    item: Inventory,
    stock: number,
    reason: string,
    at: string,
  ) {
    this.db
      .prepare("UPDATE inventory SET stock=?, updatedAt=? WHERE id=?")
      .run(stock, at, item.id);
    this.db
      .prepare("INSERT INTO inventory_changes VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), item.id, item.stock, stock, reason, at);
  }
  private transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
