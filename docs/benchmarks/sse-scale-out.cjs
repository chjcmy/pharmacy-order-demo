"use strict";
/*
 * 온유 SSE 중간 증설 실험 하네스 (실험 전용).
 *
 * - 메인/워커 모두 실제 NestJS AppModule을 띄우고, 발주는 실제
 *   payment-prepare/payment-confirm 로직을 사용한다.
 * - Toss 호출은 이 프로세스의 fetch 가로채기로 대체한다. 실제
 *   api.tosspayments.com 으로 나가는 요청은 없다. mock 승인 지연은
 *   BENCH_MOCK_TOSS_MS (기본 300ms) 고정이다.
 * - DB/Redis 설정은 실행 환경의 POSTGRES_*, REDIS_URL 을 그대로 읽는다.
 *   (러너가 프로젝트 backend/.env 를 --env-file 로 주입한다.)
 * - SSE 재고 이벤트는 Redis Pub/Sub 채널로 메인/워커에 동시에 발행하고,
 *   각 프로세스의 OfferPriceStreamService.publishStock 으로 전달한다.
 *   현재 앱의 in-process SSE를 다중 인스턴스로 확장한 실험 구성이며,
 *   현재 앱 아키텍처 자체를 뜻하지 않는다.
 * - 증설 구성에서는 워커 준비 후 메인 미들웨어가 신규 SSE 연결과
 *   자연 재연결에 HTTP 307 로 워커 주소를 알려준다.
 */
const assert = require("node:assert/strict");
const { fork } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const { setTimeout: delay } = require("node:timers/promises");

const backend = createRequire(join(__dirname, "../../backend/package.json"));
const HOSTS = ["127.0.0.1", "127.0.0.2", "127.0.0.3", "127.0.0.4"];
const SSE_OFFER = process.env.BENCH_SSE_OFFER || "sse-scaleout-20261215-sse-offer";
const OFFER_PREFIX = process.env.BENCH_OFFER_PREFIX || "sse-scaleout-20261215-offer-";
const MEMBER_EMAIL = process.env.BENCH_MEMBER_EMAIL || "sse-scaleout-20261215@example.test";
const MEMBER_PASSWORD = process.env.BENCH_MEMBER_PASSWORD || "sse-scaleout-benchmark-password";
const UNIT_PRICE = 1000;
const now = () => performance.timeOrigin + performance.now();
const iso = (t) => new Date(t).toISOString();

function pct(sorted, rank) {
  if (!sorted.length) return null;
  return sorted[Math.max(0, Math.ceil(sorted.length * rank) - 1)];
}
function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return { count: 0, p50: null, p95: null, p99: null, max: null, mean: null };
  return {
    count: sorted.length,
    p50: pct(sorted, 0.5),
    p95: pct(sorted, 0.95),
    p99: pct(sorted, 0.99),
    max: sorted[sorted.length - 1],
    mean: sorted.reduce((s, v) => s + v, 0) / sorted.length,
  };
}
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function respond(handler) {
  process.on("message", async ({ id, action, value }) => {
    try {
      const result = await handler(action, value);
      process.send({ id, result }, () => { if (action === "stop") process.disconnect(); });
    } catch (error) {
      process.send({ id, error: String(error && error.stack || error) });
    }
  });
}

async function redisClient(name) {
  const { createClient } = backend("redis");
  const client = createClient({
    url: process.env.REDIS_URL,
    name,
    socket: { connectTimeout: 5000, reconnectStrategy: false },
  });
  client.on("error", (error) => console.error(name, "redis error", error.code || error.name));
  await client.connect();
  return client;
}

function pgClient() {
  const { Client } = backend("pg");
  return new Client({
    host: process.env.POSTGRES_HOST,
    port: Number(process.env.POSTGRES_PORT),
    database: process.env.POSTGRES_DB,
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    connectionTimeoutMillis: 10000,
  });
}

/* ---------------- seed ---------------- */
async function seed({ offers, stockPerOffer }) {
  const { hashPassword } = backend("./dist/src/members/member-auth/credentials");
  const db = pgClient();
  await db.connect();
  try {
    const tables = await db.query(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('members','supplier_offers','supplier_offer_stock_units','orders','order_payments')");
    assert.equal(tables.rows[0].n, 5, "required tables missing; refusing to migrate a shared DB from the benchmark");
    await db.query("BEGIN");
    const supplier = await db.query(
      `INSERT INTO suppliers (name) VALUES ('SSE 증설 실험 공급처 2026-12-15')
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`);
    const supplierId = supplier.rows[0].id;
    const passwordHash = await hashPassword(MEMBER_PASSWORD);
    const member = await db.query(
      `INSERT INTO members (id, email, pharmacy_name, pharmacy_address, password_hash)
       VALUES ($1,$2,'SSE 증설 실험 약국','실험용 주소',$3)
       ON CONFLICT (email) DO UPDATE SET pharmacy_name=EXCLUDED.pharmacy_name,
         pharmacy_address=EXCLUDED.pharmacy_address, password_hash=EXCLUDED.password_hash
       RETURNING id`,
      [randomUUID(), MEMBER_EMAIL, passwordHash]);
    const offerIds = [];
    // dedicated SSE offer (no orders, no stock units)
    await db.query(
      `INSERT INTO products (name, specification) VALUES ('SSE 증설 실험 알림 품목','실험용')
       ON CONFLICT (name, specification) DO NOTHING`);
    await db.query(
      `INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at, sales_paused, unit_price_krw)
       SELECT $1, p.id, $2, 0, $3, true, $4 FROM products p
       WHERE p.name='SSE 증설 실험 알림 품목' AND p.specification='실험용'
       ON CONFLICT (id) DO UPDATE SET sales_paused=true, unit_price_krw=EXCLUDED.unit_price_krw`,
      [SSE_OFFER, supplierId, iso(now()), UNIT_PRICE]);
    for (let i = 0; i < offers; i++) {
      const offerId = OFFER_PREFIX + String(i).padStart(3, "0");
      offerIds.push(offerId);
      await db.query(
        `INSERT INTO products (name, specification) VALUES ($1,'실험용 포장')
         ON CONFLICT (name, specification) DO NOTHING`,
        ["SSE 증설 실험 품목 " + i]);
      await db.query(
        `INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at, sales_paused, unit_price_krw)
         SELECT $1, p.id, $2, 0, $3, false, $4 FROM products p
         WHERE p.name=$5 AND p.specification='실험용 포장'
         ON CONFLICT (id) DO UPDATE SET sales_paused=false, unit_price_krw=EXCLUDED.unit_price_krw`,
        [offerId, supplierId, iso(now()), UNIT_PRICE, "SSE 증설 실험 품목 " + i]);
    }
    // top stock units up to stockPerOffer per offer; never delete existing data
    const counts = await db.query(
      `SELECT offer_id, count(*)::int AS units,
              count(*) FILTER (WHERE reserved_by_payment_id IS NOT NULL)::int AS reserved
       FROM supplier_offer_stock_units WHERE offer_id = ANY($1) GROUP BY offer_id`,
      [offerIds]);
    const byOffer = new Map(counts.rows.map((r) => [r.offer_id, r]));
    let insertedUnits = 0;
    for (const offerId of offerIds) {
      const current = byOffer.get(offerId)?.units ?? 0;
      const missing = Math.max(0, stockPerOffer - current);
      if (missing > 0) {
        await db.query(
          `INSERT INTO supplier_offer_stock_units (offer_id)
           SELECT $1 FROM generate_series(1, $2::int)`, [offerId, missing]);
        insertedUnits += missing;
      }
      await db.query(
        "UPDATE supplier_offers SET stock = $2, updated_at = $3 WHERE id = $1",
        [offerId, Math.max(stockPerOffer, current), iso(now())]);
    }
    await db.query("COMMIT");
    const after = await db.query(
      `SELECT min(stock)::int AS min_stock, max(stock)::int AS max_stock,
              (SELECT count(*)::int FROM supplier_offer_stock_units WHERE offer_id = ANY($1)) AS units,
              (SELECT count(*)::int FROM supplier_offer_stock_units
                WHERE offer_id = ANY($1) AND reserved_by_payment_id IS NOT NULL) AS reserved
       FROM supplier_offers WHERE id = ANY($1)`, [offerIds]);
    return {
      memberId: member.rows[0].id, memberEmail: MEMBER_EMAIL,
      sseOffer: SSE_OFFER, offerIds, unitPriceKrw: UNIT_PRICE,
      stockPerOfferTarget: stockPerOffer, insertedUnits, ...after.rows[0],
    };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await db.end().catch(() => {});
  }
}

async function dbSnapshot(offerIds) {
  const db = pgClient();
  await db.connect();
  try {
    const { rows: [row] } = await db.query(
      `SELECT
        (SELECT count(*)::int FROM orders WHERE offer_id = ANY($1)) AS orders,
        (SELECT count(*)::int FROM orders WHERE offer_id = ANY($1) AND document->>'status'='ACCEPTED') AS accepted_orders,
        (SELECT count(*)::int FROM order_payments WHERE input->>'itemId' = ANY($1)) AS payments,
        (SELECT count(*)::int FROM order_payments WHERE input->>'itemId' = ANY($1) AND status='PAID') AS paid_payments,
        (SELECT count(*)::int FROM order_payments WHERE input->>'itemId' = ANY($1) AND status='PENDING') AS pending_payments,
        (SELECT count(*)::int FROM order_payments WHERE input->>'itemId' = ANY($1) AND status='REFUNDED') AS refunded_payments,
        (SELECT COALESCE(min(stock),0)::int FROM supplier_offers WHERE id = ANY($1)) AS min_stock,
        (SELECT COALESCE(max(stock),0)::int FROM supplier_offers WHERE id = ANY($1)) AS max_stock,
        (SELECT count(*)::int FROM supplier_offer_stock_units WHERE offer_id = ANY($1)) AS stock_units,
        (SELECT count(*)::int FROM supplier_offer_stock_units WHERE offer_id = ANY($1) AND reserved_by_payment_id IS NOT NULL) AS reserved_units`,
      [offerIds]);
    return row;
  } finally {
    await db.end().catch(() => {});
  }
}

/* ---------------- server (main / worker) ---------------- */
async function serve() {
  const role = process.env.BENCH_ROLE;
  const mockMs = Number(process.env.BENCH_MOCK_TOSS_MS || 300);
  // Guarantee no real Toss call: dummy test secret + fetch interception.
  process.env.TOSS_SECRET_KEY = "test_sk_benchmark_mock_only";
  const mockRecords = [];
  const originalFetch = global.fetch;
  global.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname !== "api.tosspayments.com") return originalFetch(input, init);
    const started = now();
    const body = init?.body ? JSON.parse(init.body) : {};
    await delay(mockMs);
    const ended = now();
    const isCancel = url.pathname.endsWith("/cancel");
    const paymentKey = isCancel
      ? decodeURIComponent(url.pathname.split("/")[3] || "")
      : body.paymentKey;
    mockRecords.push({ startedAt: started, endedAt: ended, durationMs: ended - started, kind: isCancel ? "cancel" : "confirm" });
    return new Response(JSON.stringify({
      orderId: body.orderId || null,
      paymentKey,
      totalAmount: body.amount ?? UNIT_PRICE,
      status: isCancel ? "CANCELED" : "DONE",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  backend("reflect-metadata");
  // Experiment harness DB pool sizing (app code has no pool config; pg default is 10,
  // which cannot serve 1,000 SSE auth lookups/sec against the remote DB).
  backend("pg").defaults.poolSize = Number(process.env.BENCH_PG_POOL || 30);
  const { NestFactory } = backend("@nestjs/core");
  const { AppModule } = backend("./dist/src/app.module");
  const { OfferPriceStreamService } = backend("./dist/src/inventory/company-offer-prices/application/offer-price-stream.service");
  const { migrate } = backend("./dist/src/database/migrate");
  const { DataSource } = backend("typeorm");

  const app = await NestFactory.create(AppModule, { logger: ["error", "warn"], abortOnError: false });
  await migrate(app.get(DataSource));
  const stream = app.get(OfferPriceStreamService);

  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  let lastCpu = process.cpuUsage();
  let lastCpuAt = now();
  const state = {
    role,
    sseCurrent: 0,
    sseAccepted: 0,
    sseClosed: 0,
    redirects: 0,
    redirectFailures: 0,
    assignEnabled: false,
    workerEndpoints: [],
    assignCursor: 0,
    orderRequests: 0,
    redisReceived: [],
    startedAt: now(),
  };

  app.use((req, res, next) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/__bench/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, role, sseCurrent: state.sseCurrent, at: now() }));
      return;
    }
    if (url.pathname === "/members/payment-prepare" || url.pathname === "/members/payment-confirm") {
      state.orderRequests++;
    }
    if (url.pathname === "/members/pharmacy-offer-prices" && req.method === "GET") {
      if (role === "main" && state.assignEnabled) {
        const localHost = req.socket.localAddress;
        const candidates = state.workerEndpoints.filter((e) => e.host === localHost);
        const pool = candidates.length ? candidates : state.workerEndpoints;
        if (!pool.length) {
          state.redirectFailures++;
          res.writeHead(503, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "worker not ready" }));
          return;
        }
        const endpoint = pool[state.assignCursor++ % pool.length];
        state.redirects++;
        res.writeHead(307, { location: `http://${endpoint.host}:${endpoint.port}${req.url}` });
        res.end();
        return;
      }
      state.sseAccepted++;
      state.sseCurrent++;
      let closed = false;
      res.on("close", () => {
        if (closed) return;
        closed = true;
        state.sseCurrent--;
        state.sseClosed++;
      });
    }
    next();
  });

  await app.listen(0, "127.0.0.1");
  const mainServer = app.getHttpServer();
  const handler = app.getHttpAdapter().getInstance();
  const listeners = [{ server: mainServer, host: "127.0.0.1" }];
  for (const host of HOSTS) {
    for (let i = 0; i < 6; i++) {
      const server = http.createServer((req, res) => handler(req, res));
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, host, resolve);
      });
      listeners.push({ server, host });
    }
  }

  const subscriber = await redisClient("bench-" + role + "-sub");
  const subscribedAt = now();
  await subscriber.subscribe(process.env.BENCH_CHANNEL, (raw) => {
    const notice = JSON.parse(raw);
    state.redisReceived.push({ sequence: notice.availableStock, at: now() });
    void stream.publishStock(notice);
  });
  const redisReadyAt = now();

  function stats() {
    const cpu = process.cpuUsage();
    const at = now();
    const cpuMs = (cpu.user + cpu.system - lastCpu.user - lastCpu.system) / 1000;
    const wallMs = at - lastCpuAt;
    lastCpu = cpu;
    lastCpuAt = at;
    const mem = process.memoryUsage();
    const result = {
      role, at,
      sseCurrent: state.sseCurrent,
      sseAccepted: state.sseAccepted,
      sseClosed: state.sseClosed,
      redirects: state.redirects,
      redirectFailures: state.redirectFailures,
      assignEnabled: state.assignEnabled,
      orderRequests: state.orderRequests,
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
      cpuPercentSinceLastSample: wallMs > 0 ? (cpuMs / wallMs) * 100 : null,
      eventLoopDelayMs: {
        mean: loopDelay.mean / 1e6,
        p95: loopDelay.percentile(95) / 1e6,
        max: loopDelay.max / 1e6,
      },
      mockCount: mockRecords.length,
    };
    loopDelay.reset();
    return result;
  }

  respond(async (action, value) => {
    if (action === "stats") return stats();
    if (action === "set-assign") {
      state.workerEndpoints = value.endpoints;
      state.assignEnabled = true;
      return { assignEnabledAt: now(), endpoints: state.workerEndpoints.length };
    }
    if (action === "mock-records") {
      return mockRecords.filter((r) => r.startedAt >= value.from && r.startedAt < value.to);
    }
    if (action === "redis-received") return state.redisReceived;
    if (action === "stop") {
      subscriber.destroy();
      for (const { server } of listeners) server.closeAllConnections?.();
      await app.close().catch(() => {});
      return { stoppedAt: now() };
    }
    throw new Error("unknown action " + action);
  });

  process.send({
    ready: true,
    role,
    endpoints: listeners.map(({ server, host }) => ({ host, port: server.address().port })),
    subscribedAt,
    redisReadyAt,
    startedAt: state.startedAt,
  });
}

/* ---------------- SSE load generator shard ---------------- */
async function loadShard() {
  const shard = Number(process.env.BENCH_SHARD);
  const clients = new Map(); // id -> client
  let token = null;
  let mainEndpoints = [];
  const portCursor = new Map(HOSTS.map((h) => [h, 10000 + shard * 11000]));
  const failures = [];
  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  let lastCpu = process.cpuUsage();
  let lastCpuAt = now();

  function nextPort(host) {
    for (;;) {
      const port = portCursor.get(host);
      if (port > 10000 + (shard + 1) * 11000 - 1) throw new Error("source ports exhausted shard " + shard);
      portCursor.set(host, port + 1);
      return port;
    }
  }
  function pickEndpoint(endpoints, host, salt) {
    const pool = endpoints.filter((e) => e.host === host);
    return pool[Math.abs(salt) % pool.length];
  }

  function rawGet({ host, port, localPort, path, kind, id }) {
    return new Promise((resolve, reject) => {
      const req = http.get({
        hostname: host, port, localAddress: host, localPort, path, agent: false,
        headers: {
          Authorization: "Bearer " + token,
          "x-bench-client": String(id),
          "x-bench-kind": kind,
        },
      }, (res) => resolve({ req, res }));
      req.on("error", reject);
      req.setTimeout(30000, () => req.destroy(new Error("connect timeout")));
    });
  }

  async function openClient(client, kind) {
    const host = HOSTS[client.id % HOSTS.length];
    const path = "/members/pharmacy-offer-prices?offerIds=" + encodeURIComponent(SSE_OFFER);
    const startedAt = now();
    let redirectAt = null;
    let endpoint = pickEndpoint(mainEndpoints, host, client.id);
    for (let hop = 0; hop <= 3; hop++) {
      let localPort;
      for (;;) {
        localPort = nextPort(host);
        try {
          var { req, res } = await rawGet({ host: endpoint.host, port: endpoint.port, localPort, path, kind, id: client.id });
          break;
        } catch (error) {
          if (["EADDRINUSE", "EADDRNOTAVAIL"].includes(error.code)) continue;
          throw error;
        }
      }
      if (res.statusCode === 307) {
        const location = res.headers.location;
        res.resume();
        await once(res, "end").catch(() => {});
        redirectAt = now();
        client.redirects++;
        if (!location) throw new Error("307 without location");
        const target = new URL(location);
        endpoint = { host: target.hostname, port: Number(target.port) };
        client.viaRedirect = true;
        continue;
      }
      if (res.statusCode !== 200 || !String(res.headers["content-type"] || "").startsWith("text/event-stream")) {
        res.resume();
        throw new Error("SSE expected 200, got " + res.statusCode);
      }
      const openedAt = now();
      client.open = true;
      client.role = client.viaRedirect ? "worker" : "main";
      client.kind = kind;
      client.openedAt = openedAt;
      client.connectMs = openedAt - startedAt;
      client.redirectMs = redirectAt ? redirectAt - startedAt : null;
      client.afterRedirectMs = redirectAt ? openedAt - redirectAt : null;
      client.req = req;
      req.setTimeout(0);
      res.setEncoding("utf8");
      let buffer = "";
      res.on("data", (chunk) => {
        buffer += chunk;
        for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (!frame.includes("event: offer-stock")) continue;
          const dataLine = frame.split("\n").find((l) => l.startsWith("data:"));
          if (!dataLine) continue;
          try {
            const notice = JSON.parse(dataLine.slice(5));
            if (notice.offerId !== SSE_OFFER) continue;
            const seq = notice.availableStock;
            const prev = client.events.get(seq);
            if (prev) prev.count++;
            else client.events.set(seq, { at: now(), count: 1 });
          } catch { /* ignore malformed frame */ }
        }
      });
      const onClose = () => {
        if (!client.open) return;
        client.open = false;
        client.closedAt = now();
        client.closes++;
        if (!client.stopping) {
          client.reconnectsScheduled++;
          setTimeout(() => {
            if (client.stopping) return;
            const originalRole = client.role;
            client.viaRedirect = false;
            openClient(client, "reconnect")
              .then(() => {
                client.reconnects++;
                client.reconnectLog.push({ at: now(), from: originalRole, to: client.role });
              })
              .catch((error) => failures.push({ id: client.id, kind: "reconnect", error: String(error.code || error.message), at: now() }));
          }, 1000).unref?.();
        }
      };
      res.on("close", onClose);
      res.on("error", onClose);
      return client;
    }
    throw new Error("too many redirects");
  }

  async function ramp({ targetPerShard, ratePerSecPerShard, kind }) {
    const startedAt = now();
    const existing = [...clients.values()].filter((c) => c.open).length;
    const need = Math.max(0, targetPerShard - existing);
    const jobs = [];
    let launched = 0;
    const failuresBefore = failures.length;
    await new Promise((resolve) => {
      if (need === 0) return resolve();
      const tickMs = 50;
      const perTick = Math.max(1, Math.round(ratePerSecPerShard * tickMs / 1000));
      const timer = setInterval(() => {
        const batch = Math.min(perTick, need - launched);
        for (let i = 0; i < batch; i++) {
          const localIndex = existing + launched;
          const id = shard * 1000000 + localIndex;
          launched++;
          let client = clients.get(id);
          if (!client) {
            client = {
              id, open: false, role: null, kind, viaRedirect: false,
              events: new Map(), redirects: 0, closes: 0,
              reconnects: 0, reconnectsScheduled: 0, reconnectLog: [],
              stopping: false,
            };
            clients.set(id, client);
          }
          jobs.push(openClient(client, kind).catch((error) => {
            failures.push({ id, kind, error: String(error.code || error.message), at: now() });
          }));
        }
        if (launched >= need) {
          clearInterval(timer);
          resolve();
        }
      }, tickMs);
    });
    await Promise.allSettled(jobs);
    const endedAt = now();
    const opened = [...clients.values()].filter((c) => c.open && c.openedAt >= startedAt);
    return {
      shard, startedAt, endedAt, durationMs: endedAt - startedAt,
      requested: need,
      openedInRamp: opened.length,
      openTotal: [...clients.values()].filter((c) => c.open).length,
      failures: failures.slice(failuresBefore),
      connectMs: summarize(opened.map((c) => c.connectMs)),
      redirectMs: summarize(opened.filter((c) => c.redirectMs !== null).map((c) => c.redirectMs)),
      afterRedirectMs: summarize(opened.filter((c) => c.afterRedirectMs !== null).map((c) => c.afterRedirectMs)),
      viaRedirect: opened.filter((c) => c.viaRedirect).length,
    };
  }

  function snapshot() {
    const all = [...clients.values()];
    const open = all.filter((c) => c.open);
    const byRole = { main: 0, worker: 0 };
    const byKind = {};
    for (const c of open) {
      if (byRole[c.role] !== undefined) byRole[c.role]++;
      byKind[c.kind] = (byKind[c.kind] || 0) + 1;
    }
    const cpu = process.cpuUsage();
    const at = now();
    const cpuMs = (cpu.user + cpu.system - lastCpu.user - lastCpu.system) / 1000;
    const wallMs = at - lastCpuAt;
    lastCpu = cpu; lastCpuAt = at;
    const mem = process.memoryUsage();
    const result = {
      shard, at,
      open: open.length,
      totalClients: all.length,
      byRole, byKind,
      initialOnMain: open.filter((c) => c.kind === "initial" && c.role === "main").length,
      reconnects: all.reduce((s, c) => s + c.reconnects, 0),
      reconnectsScheduled: all.reduce((s, c) => s + c.reconnectsScheduled, 0),
      closes: all.reduce((s, c) => s + c.closes, 0),
      failures: failures.length,
      rssBytes: mem.rss, heapUsedBytes: mem.heapUsed,
      cpuPercentSinceLastSample: wallMs > 0 ? (cpuMs / wallMs) * 100 : null,
      eventLoopDelayMs: { mean: loopDelay.mean / 1e6, p95: loopDelay.percentile(95) / 1e6, max: loopDelay.max / 1e6 },
    };
    loopDelay.reset();
    return result;
  }

  respond(async (action, value) => {
    if (action === "config") {
      token = value.token;
      mainEndpoints = value.mainEndpoints;
      return { ok: true };
    }
    if (action === "ramp") return ramp(value);
    if (action === "snapshot") return snapshot();
    if (action === "wait-seq") {
      const { sequence, deadline } = value;
      while (now() < deadline) {
        const open = [...clients.values()].filter((c) => c.open);
        if (open.every((c) => c.events.has(sequence))) break;
        await delay(25);
      }
      return [...clients.values()].map((c) => {
        const event = c.events.get(sequence);
        return {
          id: c.id, kind: c.kind, role: c.role, open: c.open,
          receivedAt: event ? event.at : null,
          duplicates: event ? event.count - 1 : 0,
        };
      });
    }
    if (action === "stop") {
      for (const c of clients.values()) {
        c.stopping = true;
        c.req?.destroy();
      }
      return { stoppedAt: now() };
    }
    throw new Error("unknown action " + action);
  });
  process.send({ ready: true, shard });
}

/* ---------------- order load generator ---------------- */
async function orderShard() {
  let token = null;
  let endpoints = [];
  let offerIds = [];
  const agent = new http.Agent({ keepAlive: true, maxSockets: 256, maxFreeSockets: 64 });
  const flows = [];
  let running = null;
  let cursor = 0;

  function request(path, { headers = {}, body } = {}) {
    const endpoint = endpoints[cursor++ % endpoints.length];
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify(body);
      const req = http.request({
        hostname: endpoint.host, port: endpoint.port, path, method: "POST", agent,
        headers: {
          Authorization: "Bearer " + token,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
          ...headers,
        },
      }, (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(data); } catch { /* keep null */ }
          resolve({ status: res.statusCode, json, text: data.slice(0, 300) });
        });
      });
      req.on("error", reject);
      req.setTimeout(30000, () => req.destroy(new Error("order request timeout")));
      req.end(payload);
    });
  }

  async function runFlow(scheduledAt, index) {
    const offerId = offerIds[index % offerIds.length];
    const flow = {
      index, offerId, scheduledAt,
      startedAt: now(), prepareEndedAt: null, confirmStartedAt: null, endedAt: null,
      prepareStatus: null, confirmStatus: null, outcome: "started", error: null,
    };
    flows.push(flow);
    const paymentId = randomUUID();
    try {
      const prepare = await request("/members/payment-prepare", {
        headers: { "idempotency-key": paymentId },
        body: { itemId: offerId, quantity: 1, expectedUnitPriceKrw: UNIT_PRICE },
      });
      flow.prepareStatus = prepare.status;
      flow.prepareEndedAt = now();
      if (prepare.status < 200 || prepare.status >= 300) {
        flow.outcome = "prepare-failed";
        flow.error = prepare.text;
        flow.endedAt = now();
        return flow;
      }
      flow.confirmStartedAt = now();
      const confirm = await request("/members/payment-confirm", {
        body: { orderId: paymentId, amount: UNIT_PRICE, paymentKey: "bench-" + paymentId },
      });
      flow.confirmStatus = confirm.status;
      flow.endedAt = now();
      if (confirm.status >= 200 && confirm.status < 300) flow.outcome = "accepted";
      else {
        flow.outcome = "confirm-failed";
        flow.error = confirm.text;
      }
    } catch (error) {
      flow.outcome = flow.confirmStartedAt ? "confirm-error" : "prepare-error";
      flow.error = String(error.code || error.message);
      flow.endedAt = now();
    }
    return flow;
  }

  function summarizeFlows(list, scheduledCount) {
    const accepted = list.filter((f) => f.outcome === "accepted");
    return {
      scheduled: scheduledCount,
      started: list.length,
      notStarted: scheduledCount - list.length,
      completed: list.filter((f) => f.endedAt).length,
      accepted: accepted.length,
      prepareFailed: list.filter((f) => f.outcome.startsWith("prepare")).length,
      confirmFailed: list.filter((f) => f.outcome.startsWith("confirm")).length,
      startLagMs: summarize(list.map((f) => f.startedAt - f.scheduledAt)),
      totalMs: summarize(accepted.map((f) => f.endedAt - f.startedAt)),
      totalFromScheduledMs: summarize(accepted.map((f) => f.endedAt - f.scheduledAt)),
      prepareMs: summarize(list.filter((f) => f.prepareEndedAt).map((f) => f.prepareEndedAt - f.startedAt)),
      waitMs: summarize(accepted.map((f) => f.confirmStartedAt - f.prepareEndedAt)),
      confirmMs: summarize(accepted.map((f) => f.endedAt - f.confirmStartedAt)),
      byOffer: Object.fromEntries(offerIds.map((id) => [id, list.filter((f) => f.offerId === id).length])),
      errors: list.filter((f) => f.outcome !== "accepted").slice(0, 20)
        .map((f) => ({ index: f.index, outcome: f.outcome, prepareStatus: f.prepareStatus, confirmStatus: f.confirmStatus, error: f.error })),
    };
  }

  respond(async (action, value) => {
    if (action === "config") {
      token = value.token;
      endpoints = value.mainEndpoints;
      offerIds = value.offerIds;
      return { ok: true };
    }
    if (action === "start") {
      assert.ok(!running, "order load already running");
      const { ratePerSec, startAt } = value;
      const state = { ratePerSec, startAt, scheduled: 0, jobs: [], timer: null, stoppedAt: null };
      running = state;
      const tick = () => {
        const horizon = now() + 20;
        for (;;) {
          const scheduledAt = startAt + (state.scheduled * 1000) / ratePerSec;
          if (scheduledAt > horizon) break;
          const index = state.scheduled++;
          const waitMs = Math.max(0, scheduledAt - now());
          const job = delay(waitMs).then(() => runFlow(scheduledAt, index));
          state.jobs.push(job);
        }
      };
      tick();
      state.timer = setInterval(tick, 10);
      return { startedAt: startAt, ratePerSec };
    }
    if (action === "stop-load") {
      assert.ok(running, "order load not running");
      const state = running;
      running = null;
      clearInterval(state.timer);
      const stopRequestedAt = now();
      // flows scheduled after the stop instant are not counted as scheduled
      const scheduledCount = Math.max(0, Math.floor(((stopRequestedAt - state.startAt) * state.ratePerSec) / 1000));
      const drainStartedAt = now();
      await Promise.race([
        Promise.allSettled(state.jobs),
        delay(value?.drainTimeoutMs || 30000),
      ]);
      const drainMs = now() - drainStartedAt;
      const list = flows.filter((f) => f.scheduledAt >= state.startAt && f.scheduledAt < stopRequestedAt);
      return {
        ratePerSec: state.ratePerSec,
        startAt: state.startAt,
        stopRequestedAt,
        drainMs,
        inFlightAtStop: state.jobs.length - list.filter((f) => f.endedAt && f.endedAt <= stopRequestedAt).length,
        summary: summarizeFlows(list, scheduledCount),
        flows: list,
      };
    }
    if (action === "summary-between") {
      const list = flows.filter((f) => f.scheduledAt >= value.from && f.scheduledAt < value.to);
      const scheduledCount = value.ratePerSec
        ? Math.round(((value.to - value.from) / 1000) * value.ratePerSec)
        : list.length;
      return summarizeFlows(list, scheduledCount);
    }
    if (action === "flows-between") {
      return flows.filter((f) => f.scheduledAt >= value.from && f.scheduledAt < value.to);
    }
    if (action === "stop-process") {
      agent.destroy();
      return { stoppedAt: now() };
    }
    throw new Error("unknown action " + action);
  });
  process.send({ ready: true });
}

/* ---------------- orchestrator ---------------- */
function boot(mode, env, heapMiB) {
  const startedAt = now();
  const child = fork(__filename, [mode], {
    env: { ...process.env, ...env },
    execArgv: heapMiB ? [`--max-old-space-size=${heapMiB}`] : [],
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  const pending = new Map();
  let index = 0;
  child.on("exit", (code, signal) => {
    for (const { reject } of pending.values()) reject(new Error(`${mode} exited code=${code} signal=${signal}`));
    pending.clear();
  });
  const initPromise = Promise.race([
    once(child, "message"),
    once(child, "exit").then(([code, signal]) => { throw new Error(`${mode} exited code=${code} signal=${signal}`); }),
  ]);
  child.on("message", (msg) => {
    if (!msg || msg.id === undefined) return;
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error));
    else waiter.resolve(msg.result);
  });
  const ask = (action, value) => new Promise((resolve, reject) => {
    const id = ++index;
    pending.set(id, { resolve, reject });
    child.send({ id, action, value }, (error) => {
      if (error) { pending.delete(id); reject(error); }
    });
  });
  return initPromise.then(([init]) => ({
    child, ask, init, startupMs: now() - startedAt, startedAt,
  }));
}

async function stopChild(proc, action = "stop") {
  if (!proc || proc.child.exitCode !== null) return;
  const exit = once(proc.child, "exit").catch(() => {});
  try { await Promise.race([proc.ask(action), delay(15000)]); } catch { /* fall through */ }
  if (proc.child.exitCode === null) proc.child.kill("SIGTERM");
  await Promise.race([exit, delay(10000)]);
  if (proc.child.exitCode === null) proc.child.kill("SIGKILL");
}

function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg);
    if (match) args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function cgroupInfo() {
  const read = (path) => { try { return fs.readFileSync(path, "utf8").trim(); } catch { return null; } };
  return {
    memoryMax: read("/sys/fs/cgroup/memory.max"),
    memoryCurrent: read("/sys/fs/cgroup/memory.current"),
    cpuMax: read("/sys/fs/cgroup/cpu.max"),
    nofileSoft: (() => { try { return fs.readFileSync("/proc/self/limits", "utf8").split("\n").find((l) => l.startsWith("Max open files"))?.trim(); } catch { return null; } })(),
  };
}

async function login(mainEndpoints) {
  const endpoint = mainEndpoints[0];
  const response = await fetch(`http://${endpoint.host}:${endpoint.port}/members/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: MEMBER_EMAIL, password: MEMBER_PASSWORD, accountType: "pharmacy" }),
  });
  assert.equal(response.status, 200, "benchmark member login failed: " + response.status);
  const body = await response.json();
  assert.ok(body.token, "login token missing");
  return body.token;
}

async function healthCheck(endpoints) {
  const endpoint = endpoints[0];
  const startedAt = now();
  const response = await fetch(`http://${endpoint.host}:${endpoint.port}/__bench/health`);
  assert.equal(response.status, 200);
  await response.json();
  return { startedAt, endedAt: now(), durationMs: now() - startedAt };
}

function burstSummary(records, publishStartedAt) {
  const group = (list) => {
    const times = list.filter((r) => r.receivedAt).map((r) => r.receivedAt - publishStartedAt);
    return {
      expected: list.length,
      received: times.length,
      missing: list.length - times.length,
      duplicates: list.reduce((s, r) => s + r.duplicates, 0),
      ...summarize(times),
    };
  };
  return {
    total: group(records),
    main: group(records.filter((r) => r.role === "main")),
    worker: group(records.filter((r) => r.role === "worker")),
    initial: group(records.filter((r) => r.kind === "initial")),
    new: group(records.filter((r) => r.kind === "new")),
    reconnect: group(records.filter((r) => r.kind === "reconnect")),
  };
}

async function orchestrate(args) {
  const mode = args.mode || "scale-out";
  const outPath = args.out;
  const offers = Number(args.offers || 200);
  const stockPerOffer = Number(args.stock || 300);
  const settleMs = Number(args.settleMs ?? 30000);
  const measureMs = Number(args.measureMs ?? 60000);
  const rampRate = Number(args.rampRate ?? 1000);
  const orderRate = Number(args.rate ?? 0);
  const targets = (args.targets || "80000,90000,100000").split(",").map(Number);
  const channel = "onyu:benchmark:sse-scale-out:" + randomUUID();
  const result = {
    kind: "onyu-sse-scale-out",
    mode,
    startedAt: iso(now()),
    config: {
      targets, settleMs, measureMs, rampRatePerSec: rampRate, orderRatePerSec: orderRate,
      offers, stockPerOffer, mockTossMs: Number(process.env.BENCH_MOCK_TOSS_MS || 300),
      loadGenerators: 4, sseOffer: SSE_OFFER, channel,
      heapMiB: { main: 6656, worker: 3328, loadShard: 2048, order: 512 }, pgPoolPerServer: Number(process.env.BENCH_PG_POOL || 30),
      note: "DB/Redis from project backend/.env via --env-file; experiment member/offers are identifiable; Toss fetch is mocked in-process, no real Toss call.",
    },
    environment: {
      node: process.version, arch: process.arch, platform: process.platform,
      cgroup: cgroupInfo(),
      cpuCount: require("node:os").cpus().length,
      totalMemBytes: require("node:os").totalmem(),
    },
    stages: [],
    events: [],
  };
  const save = () => { if (outPath) fs.writeFileSync(outPath, JSON.stringify(result, null, 2)); };
  const log = (...parts) => console.error(iso(now()), ...parts);

  result.seed = await seed({ offers, stockPerOffer });
  result.dbBefore = await dbSnapshot(result.seed.offerIds);
  log("seeded offers", offers, "stock/offer", result.seed.min_stock, "-", result.seed.max_stock);
  save();

  const publisher = await redisClient("bench-publisher");
  let main = null, worker = null;
  const loadShards = [];
  let orderGen = null;
  let sequence = 1000000 + Math.floor(Math.random() * 100000);
  let orderRunning = false;
  let orderStartAt = null;

  async function sampleResources(label) {
    const sample = { label, at: now(), cgroupMemoryCurrent: cgroupInfo().memoryCurrent };
    if (main) sample.main = await main.ask("stats");
    if (worker) sample.worker = await worker.ask("stats");
    sample.loadShards = await Promise.all(loadShards.map((s) => s.ask("snapshot")));
    return sample;
  }

  async function orderSummaryBetween(from, to) {
    if (!orderGen || !orderRate) return null;
    const summary = await orderGen.ask("summary-between", { from, to, ratePerSec: orderRate });
    const mock = main ? await main.ask("mock-records", { from, to }) : [];
    summary.mockApprovalMs = summarize(mock.filter((m) => m.kind === "confirm").map((m) => m.durationMs));
    summary.mockCancelCount = mock.filter((m) => m.kind === "cancel").length;
    return summary;
  }

  async function burst(label) {
    const seq = ++sequence;
    const publishStartedAt = now();
    const receivers = await publisher.publish(channel, JSON.stringify({ offerId: SSE_OFFER, availableStock: seq }));
    const publishAckAt = now();
    const deadline = publishStartedAt + 30000;
    const perShard = await Promise.all(loadShards.map((s) => s.ask("wait-seq", { sequence: seq, deadline })));
    const records = perShard.flat();
    const summary = burstSummary(records, publishStartedAt);
    const entry = {
      label, sequence: seq,
      publishStartedAt, publishAckMs: publishAckAt - publishStartedAt, receivers,
      ...summary,
    };
    log("burst", label, "seq", seq, "received", summary.total.received + "/" + summary.total.expected,
      "p95ms", summary.total.p95 && Math.round(summary.total.p95),
      "main p95", summary.main.p95 && Math.round(summary.main.p95),
      "worker p95", summary.worker.p95 && Math.round(summary.worker.p95));
    return entry;
  }

  async function stage(label, target, { rampKind = "new" } = {}) {
    const entry = { label, target, startedAt: now() };
    result.stages.push(entry);
    const currentOpen = loadShards.length
      ? (await Promise.all(loadShards.map((s) => s.ask("snapshot")))).reduce((s, x) => s + x.open, 0)
      : 0;
    if (target > currentOpen) {
      const rampStartedAt = now();
      log("ramping to", target, "at", rampRate, "/s");
      const perShardTarget = Math.ceil(target / loadShards.length);
      const ramps = await Promise.all(loadShards.map((s) => s.ask("ramp", {
        targetPerShard: perShardTarget,
        ratePerSecPerShard: rampRate / loadShards.length,
        kind: rampKind,
      })));
      const rampEndedAt = now();
      entry.ramp = {
        startedAt: rampStartedAt, endedAt: rampEndedAt, durationMs: rampEndedAt - rampStartedAt,
        requested: ramps.reduce((s, r) => s + r.requested, 0),
        opened: ramps.reduce((s, r) => s + r.openedInRamp, 0),
        failures: ramps.flatMap((r) => r.failures),
        viaRedirect: ramps.reduce((s, r) => s + r.viaRedirect, 0),
        connectMs: summarize(ramps.flatMap((r) => [r.connectMs.p50, r.connectMs.p95].filter((v) => v !== null))),
        perShard: ramps,
        order: await orderSummaryBetween(rampStartedAt, rampEndedAt),
      };
      // exact connect percentiles need raw values; per-shard summaries are kept above.
      log("ramp done open", ramps.reduce((s, r) => s + r.openTotal, 0), "failures", entry.ramp.failures.length);
    }
    entry.afterRamp = await sampleResources(label + ":after-ramp");
    log("settle", settleMs, "ms at", target);
    const settleStartedAt = now();
    await delay(settleMs);
    entry.settle = {
      startedAt: settleStartedAt, endedAt: now(),
      order: await orderSummaryBetween(settleStartedAt, now()),
    };
    entry.beforeMeasure = await sampleResources(label + ":before-measure");
    const measureStartedAt = now();
    log("measure", measureMs, "ms at", target);
    entry.bursts = [];
    const burstOffsets = [0.15, 0.5, 0.85].map((f) => Math.floor(measureMs * f));
    entry.resourceSamples = [];
    let elapsed = 0;
    for (const offset of burstOffsets) {
      await delay(Math.max(0, offset - elapsed));
      elapsed = offset;
      entry.bursts.push(await burst(label));
      entry.resourceSamples.push(await sampleResources(label + ":during-measure"));
    }
    await delay(Math.max(0, measureMs - elapsed));
    const measureEndedAt = now();
    entry.measure = {
      startedAt: measureStartedAt, endedAt: measureEndedAt,
      order: await orderSummaryBetween(measureStartedAt, measureEndedAt),
    };
    entry.afterMeasure = await sampleResources(label + ":after-measure");
    const p95s = entry.bursts.map((b) => b.total.p95).filter((v) => v !== null);
    entry.burstMedian = {
      totalP95Ms: median(p95s),
      totalP95RangeMs: p95s.length ? [Math.min(...p95s), Math.max(...p95s)] : null,
      mainP95Ms: median(entry.bursts.map((b) => b.main.p95).filter((v) => v !== null)),
      workerP95Ms: median(entry.bursts.map((b) => b.worker.p95).filter((v) => v !== null)),
      lastReceivedMs: median(entry.bursts.map((b) => b.total.max).filter((v) => v !== null)),
    };
    entry.endedAt = now();
    save();
    log("stage done", label, "median total p95ms", entry.burstMedian.totalP95Ms && Math.round(entry.burstMedian.totalP95Ms),
      "order p95ms", entry.measure.order?.totalMs?.p95 && Math.round(entry.measure.order.totalMs.p95));
    return entry;
  }

  try {
    const mainStartedAt = now();
    main = await boot("--server", { BENCH_ROLE: "main", BENCH_CHANNEL: channel }, 6656);
    result.events.push({ event: "main-ready", at: now(), startupMs: main.startupMs, redisReadyAt: main.init.redisReadyAt });
    log("main ready in", Math.round(main.startupMs), "ms");
    const token = await login(main.init.endpoints);
    result.events.push({ event: "benchmark-member-login", at: now() });

    for (let i = 0; i < 4; i++) {
      const shard = await boot("--load", { BENCH_SHARD: String(i) }, 2048);
      await shard.ask("config", { token, mainEndpoints: main.init.endpoints });
      loadShards.push(shard);
    }
    orderGen = await boot("--order", {}, 512);
    await orderGen.ask("config", { token, mainEndpoints: main.init.endpoints, offerIds: result.seed.offerIds });

    if (mode === "prelim") {
      const rates = (args.rates || "2,5,10,15,20,25,30").split(",").map(Number);
      const warmupMs = Number(args.warmupMs ?? 5000);
      const prelimMeasureMs = Number(args.prelimMeasureMs ?? 20000);
      result.prelim = { rates, warmupMs, measureMs: prelimMeasureMs, runs: [] };
      for (const rate of rates) {
        log("prelim rate", rate, "/s");
        const startAt = now() + 500;
        await orderGen.ask("start", { ratePerSec: rate, startAt });
        await delay(500 + warmupMs + prelimMeasureMs);
        const stopped = await orderGen.ask("stop-load", { drainTimeoutMs: 30000 });
        const measureFrom = startAt + warmupMs;
        const measureTo = startAt + warmupMs + prelimMeasureMs;
        const list = stopped.flows.filter((f) => f.scheduledAt >= measureFrom && f.scheduledAt < measureTo);
        const scheduled = Math.round((prelimMeasureMs / 1000) * rate);
        const accepted = list.filter((f) => f.outcome === "accepted");
        const firstHalfLag = summarize(list.filter((f) => f.scheduledAt < measureFrom + prelimMeasureMs / 2).map((f) => f.startedAt - f.scheduledAt));
        const secondHalfLag = summarize(list.filter((f) => f.scheduledAt >= measureFrom + prelimMeasureMs / 2).map((f) => f.startedAt - f.scheduledAt));
        const mock = await main.ask("mock-records", { from: measureFrom, to: measureTo });
        const run = {
          ratePerSec: rate, startAt, measureFrom, measureTo,
          scheduled, started: list.length, notStarted: scheduled - list.length,
          accepted: accepted.length,
          failures: list.filter((f) => f.outcome !== "accepted").length,
          totalMs: summarize(accepted.map((f) => f.endedAt - f.startedAt)),
          prepareMs: summarize(list.filter((f) => f.prepareEndedAt).map((f) => f.prepareEndedAt - f.startedAt)),
          confirmMs: summarize(accepted.map((f) => f.endedAt - f.confirmStartedAt)),
          startLagMs: summarize(list.map((f) => f.startedAt - f.scheduledAt)),
          firstHalfStartLagP95Ms: firstHalfLag.p95,
          secondHalfStartLagP95Ms: secondHalfLag.p95,
          mockApprovalMs: summarize(mock.filter((m) => m.kind === "confirm").map((m) => m.durationMs)),
          drainMs: stopped.drainMs,
          errors: list.filter((f) => f.outcome !== "accepted").slice(0, 10),
          resources: await sampleResources("prelim-" + rate),
        };
        result.prelim.runs.push(run);
        save();
        log("prelim", rate, "accepted", run.accepted + "/" + scheduled,
          "total p95ms", run.totalMs.p95 && Math.round(run.totalMs.p95),
          "lag p95ms", run.startLagMs.p95 && Math.round(run.startLagMs.p95));
        await delay(2000);
      }
    } else {
      assert.ok(orderRate > 0, "--rate is required for main-only/scale-out/smoke");
      orderStartAt = now() + 500;
      await orderGen.ask("start", { ratePerSec: orderRate, startAt: orderStartAt });
      orderRunning = true;
      result.events.push({ event: "order-load-started", at: orderStartAt, ratePerSec: orderRate });

      await stage(targets[0] + "-initial", targets[0], { rampKind: "initial" });

      if (mode === "scale-out" || mode === "smoke") {
        const workerStartAt = now();
        result.events.push({ event: "worker-start", at: workerStartAt });
        log("starting second worker at", targets[0], "connections");
        worker = await boot("--server", { BENCH_ROLE: "worker", BENCH_CHANNEL: channel }, 3328);
        const health = await healthCheck(worker.init.endpoints);
        result.events.push({
          event: "worker-ready", at: now(),
          workerStartAt, startupMs: worker.startupMs,
          redisSubscribedAt: worker.init.subscribedAt,
          redisReadyAt: worker.init.redisReadyAt,
          healthCheck: health,
        });
        const assign = await main.ask("set-assign", { endpoints: worker.init.endpoints });
        result.events.push({ event: "assignment-enabled", at: assign.assignEnabledAt });
        log("worker ready, assignment enabled");
        await stage(targets[0] + "-after-worker", targets[0]);
      }
      for (const target of targets.slice(1)) {
        await stage(String(target), target);
      }
      const stopped = await orderGen.ask("stop-load", { drainTimeoutMs: 60000 });
      orderRunning = false;
      result.orderOverall = { ...stopped, flows: undefined };
      result.orderFlows = stopped.flows;
      log("order load stopped accepted", stopped.summary.accepted, "/", stopped.summary.scheduled);
    }
  } finally {
    if (orderRunning && orderGen) {
      try {
        const stopped = await orderGen.ask("stop-load", { drainTimeoutMs: 30000 });
        result.orderOverall = { ...stopped, flows: undefined };
        result.orderFlows = stopped.flows;
      } catch (error) { result.orderStopError = String(error); }
    }
    result.dbAfter = await dbSnapshot(result.seed.offerIds).catch((e) => ({ error: String(e) }));
    result.finishedAt = iso(now());
    save();
    await stopChild(orderGen, "stop-process");
    for (const shard of loadShards) await stopChild(shard);
    await stopChild(worker);
    await stopChild(main);
    publisher.destroy();
    save();
  }
  console.log(JSON.stringify({
    mode, out: outPath || null,
    stages: result.stages.map((s) => ({ label: s.label, target: s.target, burstMedian: s.burstMedian })),
    prelim: result.prelim?.runs.map((r) => ({ rate: r.ratePerSec, accepted: r.accepted, scheduled: r.scheduled, p95: r.totalMs.p95 })),
  }));
  return result;
}

async function main() {
  const mode = process.argv[2];
  if (mode === "--server") return serve();
  if (mode === "--load") return loadShard();
  if (mode === "--order") return orderShard();
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === "seed") {
    console.log(JSON.stringify(await seed({
      offers: Number(args.offers || 200),
      stockPerOffer: Number(args.stock || 300),
    }), null, 2));
    return;
  }
  await orchestrate(args);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (process.connected) process.disconnect();
});
