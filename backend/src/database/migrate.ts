import type { Pool } from "pg";
import { inTransaction } from "./transaction";

export type Migration = { id: string; sql: string };

export async function migrate(pool: Pool, migrations: readonly Migration[]): Promise<void> {
  if (new Set(migrations.map(({ id }) => id)).size !== migrations.length) {
    throw new Error("마이그레이션 ID가 중복되었습니다.");
  }
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(414001)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ id: string }>("SELECT id FROM schema_migrations");
    const applied = new Set(rows.map(({ id }) => id));
    for (const migration of migrations) {
      if (applied.has(migration.id)) continue;
      await client.query(migration.sql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
    }
  });
}
