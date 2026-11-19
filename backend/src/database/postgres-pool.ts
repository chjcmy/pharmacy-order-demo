import { Pool } from "pg";

export const POSTGRES_POOL = Symbol("POSTGRES_POOL");

export function createPostgresPool(): Pool {
  const { POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD } = process.env;
  const port = Number(POSTGRES_PORT);
  if (!POSTGRES_HOST || !POSTGRES_DB || !POSTGRES_USER || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PostgreSQL 연결 설정(POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER)을 확인하세요.");
  }
  return new Pool({
    host: POSTGRES_HOST,
    port,
    database: POSTGRES_DB,
    user: POSTGRES_USER,
    password: POSTGRES_PASSWORD,
    connectionTimeoutMillis: 5000,
  });
}
