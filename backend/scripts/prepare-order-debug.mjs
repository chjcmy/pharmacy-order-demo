import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { parseEnv } from "node:util";

const containerName = "pharmacy-order-vscode-debug";

function docker(...args) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 10_000 });
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || result.error?.message || `Docker ${args[0]} 실패`);
  }
  return result.stdout.trim();
}

const [container] = JSON.parse(docker("inspect", "--type", "container", containerName));
const dbEnv = Object.fromEntries(container.Config.Env.map((entry) => {
  const separator = entry.indexOf("=");
  return [entry.slice(0, separator), entry.slice(separator + 1)];
}));
if (dbEnv.POSTGRES_DB !== "pharmacy_debug" || !dbEnv.POSTGRES_USER || !dbEnv.POSTGRES_PASSWORD) {
  throw new Error("발주 실습용 PostgreSQL 컨테이너 설정을 확인해 주세요.");
}

if (!container.State.Running) docker("start", containerName);
const binding = docker("port", containerName, "5432/tcp");
const port = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1];
if (!port) throw new Error("발주 실습 DB의 포트는 127.0.0.1에 바인딩되어야 합니다.");

let ready = false;
for (let attempt = 0; attempt < 30; attempt++) {
  const check = spawnSync("docker", ["exec", containerName, "pg_isready", "-h", "127.0.0.1"], {
    stdio: "ignore", timeout: 2000,
  });
  if (check.status === 0) {
    ready = true;
    break;
  }
  await setTimeout(500);
}
if (!ready) throw new Error("발주 실습 DB가 시작되지 않았습니다.");

const { POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD } = dbEnv;
const pharmacyEmail = "vscode-debug@example.test";
const companyEmail = "vscode-debug-company@example.test";
const fixtures = docker("exec", containerName, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", POSTGRES_USER, "-d", POSTGRES_DB, "-c", `
  BEGIN;
  SET LOCAL lock_timeout = '3s';
  UPDATE supplier_offers
  SET stock = GREATEST(stock, 5), updated_at = CASE WHEN stock < 5 THEN '${new Date().toISOString()}' ELSE updated_at END
  WHERE id = 'vscode-debug-offer';

  INSERT INTO pharmaceutical_companies (name) VALUES ('디버깅 제약사') ON CONFLICT (name) DO NOTHING;
  UPDATE suppliers AS supplier
  SET pharmaceutical_company_id = company.id
  FROM supplier_offers AS offer, pharmaceutical_companies AS company
  WHERE offer.id = 'vscode-debug-offer' AND offer.supplier_id = supplier.id AND company.name = '디버깅 제약사';

  INSERT INTO members (id, email, pharmaceutical_company_id, password_hash)
  SELECT '${randomUUID()}', '${companyEmail}', id, 'demo-login-only'
  FROM pharmaceutical_companies WHERE name = '디버깅 제약사'
  ON CONFLICT (email) DO NOTHING;

  SELECT json_build_object(
    'pharmacyId', (SELECT id FROM members WHERE email = '${pharmacyEmail}' AND pharmacy_name IS NOT NULL AND NOT is_admin),
    'companyId', (
      SELECT member.id FROM members AS member
      JOIN suppliers AS supplier ON supplier.pharmaceutical_company_id = member.pharmaceutical_company_id
      JOIN supplier_offers AS offer ON offer.supplier_id = supplier.id
      WHERE member.email = '${companyEmail}' AND offer.id = 'vscode-debug-offer' AND NOT member.is_admin
    )
  );
  COMMIT;
`);
const { pharmacyId, companyId } = JSON.parse(fixtures);
if (!pharmacyId || !companyId) throw new Error("발주 실습용 약국 계정과 제약사 판매 품목을 확인해 주세요.");

const launchEnv = {
  NODE_ENV: "development", PORT: "14110", POSTGRES_HOST: "127.0.0.1", POSTGRES_PORT: port,
  POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD,
  DEMO_LOGIN_PHARMACY_EMAIL: pharmacyEmail, DEMO_LOGIN_MEMBER_ID: pharmacyId,
  DEMO_LOGIN_COMPANY_EMAIL: companyEmail, DEMO_LOGIN_COMPANY_MEMBER_ID: companyId,
};
const sharedEnvFile = new URL("../.env", import.meta.url);
const sharedEnv = existsSync(sharedEnvFile) ? parseEnv(readFileSync(sharedEnvFile, "utf8")) : {};
for (const key of ["OFFER_PHOTO_S3_BUCKET", "OFFER_PHOTO_S3_REGION", "AWS_REGION"]) {
  const value = process.env[key] ?? sharedEnv[key];
  if (value) launchEnv[key] = value;
}
writeFileSync(new URL("../.env.order-debug", import.meta.url),
  Object.entries(launchEnv).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n",
  { mode: 0o600 });
console.log("발주 실습 DB 준비 완료");
