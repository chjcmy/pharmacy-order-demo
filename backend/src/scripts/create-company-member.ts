import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { appMigrations } from "../app-migrations";
import { migrate } from "../database/migrate";
import { createPostgresPool } from "../database/postgres-pool";
import { hashPassword } from "../members/infrastructure/credentials";

async function main() {
  const [emailArgument, organization, ...extra] = process.argv.slice(2);
  const email = emailArgument?.trim().toLowerCase();
  const admin = organization === "--admin";
  if (extra.length || !organization?.trim() || !email ||
      !z.email().safeParse(email).success || email.length > 254 || process.stdin.isTTY) {
    throw new Error("이메일과 제약사명 또는 --admin을 전달하고, 비밀번호는 표준 입력으로 제공하세요.");
  }
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (!z.string().min(8).max(128).safeParse(password).success) {
    throw new Error("비밀번호는 8~128자여야 합니다.");
  }
  const pool = createPostgresPool();
  try {
    await migrate(pool, appMigrations);
    const id = randomUUID();
    const passwordHash = await hashPassword(password);
    const { rowCount } = admin ? await pool.query(`
      INSERT INTO members (id, email, password_hash, is_admin)
      VALUES ($1, $2, $3, true) ON CONFLICT (email) DO NOTHING
    `, [id, email, passwordHash]) : await pool.query(`
      INSERT INTO members (id, email, pharmaceutical_company_id, password_hash)
      SELECT $1, $2, id, $3 FROM pharmaceutical_companies WHERE name = $4
      ON CONFLICT (email) DO NOTHING
    `, [id, email, passwordHash, organization.trim()]);
    if (!rowCount) throw new Error(admin ? "이메일이 이미 사용 중입니다." : "제약사명과 이메일을 확인하세요.");
    console.log(admin ? "관리자 로그인 계정을 발급했습니다." : "제약사 로그인 계정을 발급했습니다.");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "제약사 계정을 발급하지 못했습니다.");
  process.exitCode = 1;
});
