import { DataSource, type QueryRunner } from "typeorm";

export async function query<T>(
  db: DataSource | QueryRunner,
  sql: string,
  params?: unknown[],
): Promise<{ rows: T[]; rowCount: number | null }> {
  if (db instanceof DataSource) {
    const runner = db.createQueryRunner();
    try {
      return await query<T>(runner, sql, params);
    } finally {
      await runner.release();
    }
  }
  const result = await db.query(sql, params, true);
  return { rows: result.records, rowCount: result.affected ?? null };
}
