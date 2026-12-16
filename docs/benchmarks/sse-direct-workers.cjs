const assert = require("node:assert/strict");
const { execFileSync, fork } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { createServer, get } = require("node:http");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const backend = createRequire(join(__dirname, "../../backend/package.json"));
const offerId = "benchmark-offer";
const loopbackHosts = process.env.BENCHMARK_LINUX_LOOPBACK === "1"
  ? ["127.0.0.1", "127.0.0.2", "127.0.0.3", "127.0.0.4"]
  : ["127.0.0.1", "::1"];
const route = "/members/pharmacy-offer-prices?offerIds=" + offerId;
const now = () => performance.timeOrigin + performance.now();
const percentile = (sorted, rank) => sorted[Math.max(0, Math.ceil(sorted.length * rank) - 1)];

function listen(server, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
}

async function redisClient() {
  const path = process.env.BENCHMARK_REDIS_SOCKET;
  assert.ok(path, "Start an isolated Redis and set BENCHMARK_REDIS_SOCKET.");
  const { createClient } = backend("redis");
  const redis = createClient({ socket: { path, reconnectStrategy: false } });
  redis.on("error", error => console.error(error.name));
  await redis.connect();
  return redis;
}

function respond(handler) {
  process.on("message", async ({ id, action, value }) => {
    try {
      const result = await handler(action, value);
      process.send({ id, result }, () => { if (action === "stop") process.disconnect(); });
    } catch (error) {
      process.send({ id, error: String(error) });
    }
  });
}

async function serve() {
  backend("reflect-metadata");
  const { NestFactory } = backend("@nestjs/core");
  const { Module } = backend("@nestjs/common");
  const { MembersService } = backend("./dist/src/members/application/members.service");
  const { CompanyOfferPricesController } = backend("./dist/src/inventory/company-offer-prices/presentation/company-offer-prices.controller");
  const { CompanyOfferPriceService } = backend("./dist/src/inventory/company-offer-prices/application/company-offer-price.service");
  const { OfferPriceStreamService } = backend("./dist/src/inventory/company-offer-prices/application/offer-price-stream.service");
  let current;
  const testCache = { client: {
    isReady: true,
    set: async (_, stock) => { current = stock; },
    get: async () => current,
  } };
  const mainOnly = process.env.BENCHMARK_ROLE === "main";
  let stream = new OfferPriceStreamService(testCache);
  class BenchmarkModule {}
  Module({ controllers: [CompanyOfferPricesController], providers: [
    { provide: MembersService, useValue: { pharmacyId: async () => "benchmark-pharmacy" } },
    { provide: CompanyOfferPriceService, useValue: {} },
    { provide: OfferPriceStreamService, useValue: stream },
  ] })(BenchmarkModule);
  const { AppModule } = mainOnly ? backend("./dist/src/app.module") : {};
  const app = await NestFactory.create(AppModule ?? BenchmarkModule, { logger: false, abortOnError: false });
  if (mainOnly) {
    app.get(MembersService).pharmacyId = async () => "benchmark-pharmacy";
    stream = app.get(OfferPriceStreamService);
    stream.redis = testCache;
  }
  const measured = process.env.BENCHMARK_DIAGNOSE === "1";
  const connectionWrites = measured ? new Float64Array(224000) : undefined;
  const connectionCallbacks = measured ? new Float64Array(224000) : undefined;
  let timing;
  if (measured) app.use((request, response, next) => {
    const connection = Number(request.headers["x-benchmark-connection"]);
    if (!Number.isInteger(connection) || connection < 0 || connection >= connectionWrites.length) return next();
    const write = response.write;
    response.write = function (chunk, encoding, callback) {
      if (!timing || !chunk.includes("event: offer-stock")) return write.apply(this, arguments);
      const sample = timing;
      const time = now();
      connectionWrites[connection] = time;
      sample.firstWrite ||= time;
      sample.lastWrite = time;
      sample.writes++;
      const originalCallback = typeof encoding === "function" ? encoding : callback;
      const writable = write.call(this, chunk, typeof encoding === "string" ? encoding : undefined, error => {
        if (!error) {
          const completed = now();
          connectionCallbacks[connection] = completed;
          sample.lastCallback = completed;
          sample.callbacks++;
        }
        originalCallback?.(error);
      });
      if (!writable) sample.backpressure++;
      return writable;
    };
    next();
  });
  await app.listen(0, "127.0.0.1");
  const main = app.getHttpServer();
  const listeners = [{ server: main, host: "127.0.0.1" }];
  const [handle] = main.listeners("request");
  for (const host of loopbackHosts) {
    for (let index = 0; index < 6; index++) {
      const server = createServer(handle);
      await listen(server, host);
      listeners.push({ server, host });
    }
  }
  const subscriber = await redisClient();
  let received;
  await subscriber.subscribe(process.env.BENCHMARK_CHANNEL, raw => {
    const notice = JSON.parse(raw);
    received = { sequence: notice.availableStock, time: now() };
    if (measured) timing = { writes: 0, callbacks: 0, backpressure: 0, firstWrite: 0, lastWrite: 0, lastCallback: 0 };
    void stream.publishStock(notice);
  });
  respond(async (action, value) => {
    if (action === "stop") {
      subscriber.destroy();
      for (const { server } of listeners) server.closeAllConnections();
      await Promise.all(listeners.slice(1).map(({ server }) => new Promise(resolve => server.close(resolve))));
      await app.close();
      return;
    }
    if (action === "connection-timing") {
      return { write: connectionWrites[value], callback: connectionCallbacks[value] };
    }
    const counts = await Promise.all(listeners.map(({ server }) => new Promise((resolve, reject) =>
      server.getConnections((error, count) => error ? reject(error) : resolve(count)))));
    return { rss: process.memoryUsage.rss(), connected: counts.reduce((sum, count) => sum + count, 0), received, timing };
  });
  process.send({ ready: listeners.map(({ server, host }) => ({ host, port: server.address().port })) });
}

function connect({ host, port }, localPort, id) {
  return new Promise((resolve, reject) => {
    const request = get({
      hostname: host, port, localAddress: host, localPort, path: route, agent: false,
      headers: { Authorization: "Bearer " + "a".repeat(43), "x-benchmark-connection": String(id) },
    }, response => {
      if (response.statusCode !== 200 || !response.headers["content-type"]?.startsWith("text/event-stream")) {
        request.destroy();
        reject(new Error("Expected SSE HTTP 200, got " + response.statusCode));
        return;
      }
      request.setTimeout(0);
      const connection = { id, request, open: true, sequence: 0, received: 0 };
      response.on("close", () => { connection.open = false; });
      response.on("error", () => { connection.open = false; });
      response.setEncoding("utf8");
      let buffer = "";
      response.on("data", chunk => {
        buffer += chunk;
        for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = frame.split("\n").find(line => line.startsWith("data:"));
          if (data && frame.includes("event: offer-stock")) {
            const notice = JSON.parse(data.slice(5));
            if (notice.offerId === offerId) {
              connection.sequence = notice.availableStock;
              connection.received = now();
            }
          }
        }
      });
      resolve(connection);
    });
    request.on("error", reject);
    request.setTimeout(15000, () => request.destroy(new Error("SSE connection timed out")));
  });
}

async function load() {
  const index = Number(process.env.BENCHMARK_SHARD);
  const connections = [];
  let endpoints;
  let failures = [];
  let discoveryMs;
  const ports = new Map(loopbackHosts.map(host => [host, 8000 + index * 14000]));
  async function open(index) {
    const host = loopbackHosts[index % loopbackHosts.length];
    const addresses = endpoints.filter(endpoint => endpoint.host === host);
    const endpoint = addresses[Math.floor(index / loopbackHosts.length) % addresses.length];
    for (;;) {
      const port = ports.get(host);
      ports.set(host, port + 1);
      if (port > 65535 || port >= 8000 + (Number(process.env.BENCHMARK_SHARD) + 1) * 14000) {
        throw new Error("Source ports exhausted in load shard " + process.env.BENCHMARK_SHARD);
      }
      try { return await connect(endpoint, port, Number(process.env.BENCHMARK_SHARD) * (loopbackHosts.length * 14000) + index); }
      catch (error) {
        if (!["EADDRINUSE", "EADDRNOTAVAIL"].includes(error.code)) throw error;
      }
    }
  }
  respond(async (action, value) => {
    if (action === "endpoints") {
      endpoints = value;
      return;
    }
    if (action === "discover") {
      const started = now();
      const response = await fetch(value);
      assert.equal(response.status, 200);
      endpoints = await response.json();
      discoveryMs = now() - started;
      return;
    }
    if (action === "ramp") {
      const started = now();
      failures = [];
      while (connections.length < value) {
        const base = connections.length;
        const batch = Math.min(90, value - base);
        const opened = await Promise.allSettled(Array.from({length: batch}, (_, offset) => open(base + offset)));
        for (const entry of opened) {
          if (entry.status === "fulfilled") connections.push(entry.value);
          else failures.push(entry.reason?.code || String(entry.reason));
        }
        if (failures.length) break;
      }
      return { connected: connections.filter(item => item.open).length, elapsedMs: now() - started, discoveryMs, failures, rss: process.memoryUsage.rss() };
    }
    if (action === "wait") {
      const { sequence, deadline } = value;
      while (now() < deadline && connections.some(item => item.open && item.sequence !== sequence)) await delay(40);
      const received = connections.filter(item => item.sequence === sequence);
      if (process.env.BENCHMARK_DIAGNOSE !== "1") return received.map(item => item.received);
      const latest = received.reduce((last, item) => !last || item.received > last.received ? item : last, undefined);
      return { times: received.map(item => item.received), latest: latest && { id: latest.id, time: latest.received } };
    }
    for (const item of connections) item.request.destroy();
  });
  process.send({ ready: true });
}

async function boot(mode, env) {
  const started = now();
  const child = fork(__filename, [mode], { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  const pending = new Map();
  let index = 0;
  child.on("exit", code => {
    for (const { reject } of pending.values()) reject(new Error(mode + " exited: " + code));
    pending.clear();
  });
  const init = await Promise.race([once(child,"message"), once(child,"exit").then(([code]) => { throw new Error(mode + " exited: " + code); })]);
  child.on("message", ({ id, result, error }) => {
    const waiter = pending.get(id);
    if (!waiter) return;
    pending.delete(id);
    if (error) waiter.reject(new Error(error));
    else waiter.resolve(result);
  });
  const ask = (action, value) => new Promise((resolve, reject) => {
    const id = ++index;
    pending.set(id, { resolve, reject });
    child.send({ id, action, value }, error => { if (error) { pending.delete(id); reject(error); } });
  });
  return { child, ask, endpoints: init[0].ready, startupMs: now() - started };
}

async function stop(process) {
  if (!process.child.connected) return;
  const exit = once(process.child,"exit");
  try { await process.ask("stop"); }
  finally { await exit; }
}

function kernelFileCounts() {
  if (process.platform !== "darwin") return undefined;
  const output = execFileSync("sysctl", ["-n", "kern.num_files", "kern.maxfiles", "kern.maxfilesperproc"], { encoding: "utf8" });
  const [allocated, systemLimit, processLimit] = output.trim().split(/\s+/).map(Number);
  return { allocated, systemLimit, processLimit };
}

async function experiment(workerCount, targets) {
  const workers = [], clients = [];
  const fileCountsAtStart = kernelFileCounts();
  const channel = "onyu:benchmark:sse:" + randomUUID();
  const publisher = await redisClient();
  let discovery;
  const mainOnly = process.env.BENCHMARK_MAIN_COMPARISON === "1" && workerCount === 1;
  try {
    workers.push(...await Promise.all(Array.from({length: workerCount}, () => boot("--worker", { BENCHMARK_CHANNEL: channel, BENCHMARK_ROLE: mainOnly ? "main" : "worker", ...(mainOnly && {REDIS_URL: ""}) }))));
    clients.push(...await Promise.all(Array.from({length: 4}, (_, index) => boot("--load", { BENCHMARK_SHARD: String(index) }))));
    if (mainOnly) {
      await Promise.all(clients.map(client => client.ask("endpoints", workers[0].endpoints)));
    } else {
      discovery = createServer((req, res) => {
        const index = Number(new URL(req.url, "http://localhost").searchParams.get("worker"));
        res.writeHead(200,{ "content-type":"application/json" });
        res.end(JSON.stringify(workers[index].endpoints));
      });
      await listen(discovery, "127.0.0.1");
      const discoveryPort = discovery.address().port;
      await Promise.all(clients.map((client, index) => client.ask("discover", "http://127.0.0.1:" + discoveryPort + "/connection-info?worker=" + index % workerCount)));
    }
    const stages = [];
    let sequence = 13;
    for (const target of targets) {
      console.error(workerCount + " worker(s): ramping to " + target);
      const rampStart = now();
      const shards = await Promise.all(clients.map(client => client.ask("ramp", target / clients.length)));
      const rampMs = now() - rampStart;
      const open = shards.reduce((sum, shard) => sum + shard.connected, 0);
      await delay(500);
      const idle = [[],[],[],[],[]];
      for (const sample of idle) {
        sample.push(...await Promise.all(workers.map(worker => worker.ask("sample"))));
        await delay(130);
      }
      const serverConnected = idle.at(-1).map(sample => sample.connected);
      const errors = shards.flatMap(shard => shard.failures);
      const bursts = [];
      const stage = {target, open, rampMs, serverConnected, errors, idle, bursts, shards, kernelFiles: kernelFileCounts()};
      stages.push(stage);
      const repetitions = process.env.BENCHMARK_STAGE_BURSTS
        ? Number(process.env.BENCHMARK_STAGE_BURSTS)
        : target === targets.at(-1) ? Number(process.env.BENCHMARK_BURSTS || 3) : 1;
      for (let round = 0; round < repetitions; round++) {
        const stock = ++sequence;
        const started = now();
        const receiverCount = await publisher.publish(channel, JSON.stringify({ offerId, availableStock: stock }));
        const publishAckMs = now() - started;
        assert.equal(receiverCount, workerCount);
        const results = await Promise.all(clients.map(client => client.ask("wait", { sequence: stock, deadline: started + Number(process.env.BENCHMARK_EVENT_TIMEOUT_MS || 45000) })));
        const workerSamples = await Promise.all(workers.map(worker => worker.ask("sample")));
        const measured = process.env.BENCHMARK_DIAGNOSE === "1";
        const readings = measured ? results.map(result => result.times) : results;
        const byWorker = Array.from({ length: workerCount }, (_, index) =>
          readings.flatMap((arr, shard) => shard % workerCount === index ? arr : []).map(time => time - started).sort((a,b) => a-b));
        const summary = sorted => ({received: sorted.length, p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95), last: sorted.at(-1)});
        const total = summary(byWorker.flat().sort((a,b) => a-b));
        const burst = { total, byWorker: byWorker.map(summary), publishAckMs, workerRedisReceiveMs: workerSamples.map(sample => sample.received.time - started) };
        if (measured) {
          const latest = results.map(({latest}, shard) => ({...latest, worker: shard % workerCount}))
            .filter(item => item.time).sort((a,b) => b.time - a.time)[0];
          const lastConnection = latest && await workers[latest.worker].ask("connection-timing", latest.id);
          burst.workerWrites = workerSamples.map(({timing}) => ({
            writes: timing.writes, callbacks: timing.callbacks, backpressure: timing.backpressure,
            first: timing.firstWrite - started, last: timing.lastWrite - started, callbackLast: timing.lastCallback - started,
          }));
          burst.lastClient = latest && {
            worker: latest.worker, writeMs: lastConnection.write - started,
            callbackMs: lastConnection.callback - started, parsedMs: latest.time - started,
          };
        }
        bursts.push(burst);
        console.error(workerCount + " worker(s), target " + target + ", round " + (round+1) + ": " + total.received + "/" + open + " in " + Math.round(total.last) + " ms");
      }
      if (errors.length || open !== target) break;
    }
    return { workerCount, topology: mainOnly ? "main-only" : "sse-workers", workerStartupMs: workers.map(worker => worker.startupMs), fileCountsAtStart, stages };
  } finally {
    await Promise.allSettled(clients.map(stop));
    await Promise.allSettled(workers.map(stop));
    discovery?.close();
    publisher.destroy();
  }
}

async function main() {
  const counts = process.env.BENCHMARK_WORKERS ? process.env.BENCHMARK_WORKERS.split(",").map(Number) : [1, 2];
  assert.ok(counts.every(count => count === 1 || count === 2));
  const targets = process.env.BENCHMARK_TARGETS
    ? process.env.BENCHMARK_TARGETS.split(",").map(Number)
    : process.env.BENCHMARK_SMOKE === "1" ? [400] : [10000, 50000, 100000];
  assert.ok(targets.every(target => Number.isSafeInteger(target) && target > 0 && target % 4 === 0));
  for (const [index, workerCount] of counts.entries()) {
    if (index > 0) await delay(Number(process.env.BENCHMARK_COOLDOWN_MS || 4000));
    const result = await experiment(workerCount, targets);
    console.log(JSON.stringify({ node: process.version, arch: process.arch, ...result }));
  }
}

const mode = process.argv[2];
(mode === "--worker" ? serve() : mode === "--load" ? load() : main()).catch(error => {
  console.error(error);
  process.exitCode = 1;
  if (process.connected) process.disconnect();
});
