import { DatabaseSync } from "node:sqlite";
import { appMigrations } from "../app-migrations";
import { migrate } from "../database/migrate";
import { createPostgresPool } from "../database/postgres-pool";
import { inTransaction } from "../database/transaction";

async function main() {
  const sqlite = new DatabaseSync(process.argv[2] ?? "./data/pharmacy.sqlite", { readOnly: true });
  try {
    sqlite.exec("BEGIN");
    const items = sqlite.prepare("SELECT * FROM inventory ORDER BY id").all();
    const orders = sqlite.prepare("SELECT * FROM orders ORDER BY rowid").all();
    const changes = sqlite.prepare("SELECT * FROM inventory_changes ORDER BY rowid").all();
    const pool = createPostgresPool();
    try {
      await migrate(pool, appMigrations);
      const imported = await inTransaction(pool, async (client) => {
        await client.query("LOCK TABLE supplier_offers, orders, inventory_changes, data_imports IN EXCLUSIVE MODE");
        const marker = await client.query("SELECT 1 FROM data_imports WHERE name='sqlite-v1'");
        if (marker.rowCount) return false;
        const existing = await client.query("SELECT 1 FROM orders UNION ALL SELECT 1 FROM inventory_changes LIMIT 1");
        if (existing.rowCount) throw new Error("대상 DB에 발주 또는 재고 변경 기록이 있어 가져오기를 중단했습니다.");
        for (const item of items) {
          await client.query(
            "INSERT INTO products (name, specification) VALUES ($1,$2) ON CONFLICT DO NOTHING",
            [item.name, item.specification],
          );
          await client.query("INSERT INTO suppliers (name) VALUES ($1) ON CONFLICT DO NOTHING", [item.supplier]);
          await client.query(
            `INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at)
             SELECT $1, p.id, s.id, $5, $6 FROM products p CROSS JOIN suppliers s
             WHERE p.name = $2 AND p.specification = $3 AND s.name = $4
             ON CONFLICT (id) DO UPDATE SET product_id = excluded.product_id,
                 supplier_id = excluded.supplier_id, stock = excluded.stock, updated_at = excluded.updated_at`,
            [item.id, item.name, item.specification, item.supplier, item.stock, item.updatedAt],
          );
        }
        for (const order of orders) {
          await client.query(
            `INSERT INTO orders (id, "requestKey", fingerprint, document, offer_id)
             VALUES ($1,$2,$3,$4,($4::jsonb)->>'itemId')`,
            [order.id, order.requestKey, order.fingerprint, order.document],
          );
        }
        for (const change of changes) {
          await client.query(
            "INSERT INTO inventory_changes VALUES ($1,$2,$3,$4,$5,$6)",
            [change.id, change.itemId, change.beforeStock, change.afterStock, change.reason, change.at],
          );
        }
        await client.query("INSERT INTO data_imports VALUES ('sqlite-v1')");
        return true;
      });
      console.log(imported
        ? `품목 ${items.length}건, 주문 ${orders.length}건, 재고 변경 ${changes.length}건을 가져왔습니다.`
        : "SQLite 기록을 이미 가져왔습니다.");
    } finally {
      await pool.end();
    }
  } finally {
    sqlite.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "가져오기 실패");
  process.exitCode = 1;
});
