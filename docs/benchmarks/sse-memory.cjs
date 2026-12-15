const assert = require("node:assert/strict");
const { fork } = require("node:child_process");
const { createServer, get } = require("node:http");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const backend = createRequire(join(__dirname, "../../backend/package.json"));
const offerId = "benchmark-offer";

async function serve() {
  backend("reflect-metadata");
  const { NestFactory } = backend("@nestjs/core");
  const { Module } = backend("@nestjs/common");
  const { MembersService } = backend("./dist/src/members/application/members.service");
  const { CompanyOfferPricesController } = backend("./dist/src/inventory/company-offer-prices/presentation/company-offer-prices.controller");
  const { CompanyOfferPriceService } = backend("./dist/src/inventory/company-offer-prices/application/company-offer-price.service");
  const { OfferPriceStreamService } = backend("./dist/src/inventory/company-offer-prices/application/offer-price-stream.service");
  const cache = new Map();
  const stream = new OfferPriceStreamService({ client: {
    isReady: true,
    set: async (key, value) => { cache.set(key, value); },
    get: async (key) => cache.get(key) ?? null,
  } });
  class BenchmarkModule {}
  Module({
    controllers: [CompanyOfferPricesController],
    providers: [
      { provide: MembersService, useValue: { pharmacyId: async () => "benchmark-pharmacy" } },
      { provide: CompanyOfferPriceService, useValue: {} },
      { provide: OfferPriceStreamService, useValue: stream },
    ],
  })(BenchmarkModule);
  const app = await NestFactory.create(BenchmarkModule, { logger: false, abortOnError: false });
  await app.listen(0, "127.0.0.1");
  const server = app.getHttpServer();
  const servers = [{ listener: server, host: "127.0.0.1" }];
  if (process.argv.includes("--scale")) {
    const [handleRequest] = server.listeners("request");
    for (const host of ["127.0.0.1", "::1"]) {
      for (let index = 0; index < 6; index++) {
        const listener = createServer(handleRequest);
        await new Promise((resolve, reject) => {
          listener.once("error", reject);
          listener.listen(0, host, resolve);
        });
        servers.push({ listener, host });
      }
    }
  }
  const connections = async () => (await Promise.all(servers.map(({ listener }) =>
    new Promise((resolve, reject) =>
      listener.getConnections((error, count) => error ? reject(error) : resolve(count))))))
    .reduce((total, count) => total + count, 0);
  process.send({ endpoints: servers.map(({ listener, host }) => ({ port: listener.address().port, host })) });
  let sampledPeakRss = 0;
  let sampler;
  const sampleRss = () => { sampledPeakRss = Math.max(sampledPeakRss, process.memoryUsage.rss()); };
  process.on("message", async (command) => {
    if (command === "stop") {
      clearInterval(sampler);
      for (const { listener } of servers) listener.closeAllConnections();
      await Promise.all(servers.slice(1).map(({ listener }) => new Promise(resolve => listener.close(resolve))));
      await app.close();
      process.disconnect();
    } else if (command === "publish") {
      sampledPeakRss = 0;
      sampleRss();
      if (process.argv.includes("--scale")) {
        clearInterval(sampler);
        sampler = setInterval(sampleRss, 100);
      }
      stream.publish({ offerId, newPrice: 5000 });
      await stream.publishStock({ offerId, availableStock: 16 });
      sampleRss();
      process.send({ published: true });
    } else if (command === "peak") {
      clearInterval(sampler);
      sampleRss();
      process.send({ sampledPeakRss });
    } else {
      process.send({ ...process.memoryUsage(), connections: await connections() });
    }
  });
}

function reply(child) {
  return new Promise((resolve, reject) => {
    const onExit = (code) => {
      child.off("message", onMessage);
      reject(new Error(`Benchmark process exited with code ${code}`));
    };
    const onMessage = (message) => {
      child.off("exit", onExit);
      resolve(message);
    };
    child.once("message", onMessage);
    child.once("exit", onExit);
  });
}

function openStream({ port, host }, localPort) {
  return new Promise((resolve, reject) => {
    const request = get({
      hostname: host,
      port,
      ...(localPort === undefined ? {} : { localAddress: host, localPort }),
      path: `/members/pharmacy-offer-prices?offerIds=${offerId}`,
      headers: { Authorization: `Bearer ${"a".repeat(43)}` },
      agent: false,
    }, (response) => {
      if (response.statusCode !== 200 || !response.headers["content-type"]?.startsWith("text/event-stream")) {
        request.destroy();
        reject(new Error(`Expected SSE, got HTTP ${response.statusCode}`));
        return;
      }
      request.setTimeout(0);
      const events = new Set();
      let buffer = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        buffer += chunk;
        for (let end = buffer.indexOf("\n\n"); end !== -1; end = buffer.indexOf("\n\n")) {
          const event = buffer.slice(0, end);
          for (const type of ["offer-price", "offer-stock"]) {
            if (event.includes(`event: ${type}`)) events.add(type);
          }
          buffer = buffer.slice(end + 2);
        }
      });
      resolve({ request, events });
    });
    request.setTimeout(8000, () => request.destroy(new Error("SSE connection timed out")));
    request.on("error", reject);
  });
}

function scaledConnector(endpoints) {
  const pools = ["127.0.0.1", "::1"].map((host) => ({
    endpoints: endpoints.filter((endpoint) => endpoint.host === host),
    nextPort: 8000,
  }));
  return async (index) => {
    const pool = pools[index % pools.length];
    const endpoint = pool.endpoints[Math.floor(index / pools.length) % pool.endpoints.length];
    while (pool.nextPort <= 65535) {
      try {
        return await openStream(endpoint, pool.nextPort++);
      } catch (error) {
        if (error.code !== "EADDRINUSE" && error.code !== "EADDRNOTAVAIL") throw error;
      }
    }
    throw new Error(`No source ports left for ${endpoint.host}`);
  };
}

async function benchmark() {
  const scale = process.argv.includes("--scale");
  const targets = scale ? [0, 10000, 100000] : [0, 100, 1000];
  const rounds = scale ? 1 : 3;
  const runs = [];
  for (let round = 1; round <= rounds; round++) {
    const child = fork(__filename, scale ? ["--server", "--scale"] : ["--server"], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const streams = [];
    const ask = (command) => {
      const pending = reply(child);
      child.send(command);
      return pending;
    };
    try {
      const { endpoints } = await reply(child);
      const connect = scale ? scaledConnector(endpoints) : () => openStream(endpoints[0]);
      const warmup = await Promise.all(Array.from({ length: 20 }, () => openStream(endpoints[0])));
      await ask("publish");
      for (const stream of warmup) stream.request.destroy();
      const stages = [];
      let failure = null;
      for (const target of targets) {
        while (streams.length < target) {
          const size = Math.min(scale ? 240 : 50, target - streams.length);
          const offset = streams.length;
          const opened = await Promise.allSettled(Array.from({ length: size }, (_, i) => connect(offset + i)));
          for (const stream of opened) {
            if (stream.status === "fulfilled") streams.push(stream.value);
            else failure ??= { target, message: String(stream.reason), code: stream.reason?.code };
          }
          if (failure) break;
        }
        await delay(1200);
        const samples = [];
        for (let index = 0; index < 5; index++) {
          const sample = await ask("sample");
          assert.equal(sample.connections, streams.length);
          samples.push(sample);
          await delay(250);
        }
        stages.push({ target, samples });
        if (scale) {
          const checks = [];
          const bursts = target === 10000 || target === 100000 ? 3 : 1;
          for (let burst = 0; burst < bursts; burst++) {
            for (const stream of streams) stream.events.clear();
            const started = performance.now();
            await ask("publish");
            const deadline = Date.now() + 30000;
            while (streams.some(({ events }) => events.size !== 2) && Date.now() < deadline) await delay(20);
            const receivedBoth = streams.filter(({ events }) => events.size === 2).length;
            const publishWallMs = performance.now() - started;
            const { sampledPeakRss } = await ask("peak");
            checks.push({ receivedBoth, publishWallMs, sampledPeakRss });
          }
          const receivedBoth = Math.min(...checks.map(check => check.receivedBoth));
          Object.assign(stages.at(-1), { receivedBoth, checks });
          process.stderr.write(`Target ${target}: open ${streams.length}, received both ${receivedBoth}\n`);
          if (failure || receivedBoth !== streams.length) break;
        }
      }
      if (scale) {
        runs.push({ round, listeners: endpoints.length, stages, failure });
        continue;
      }
      await ask("publish");
      const deadline = Date.now() + 5000;
      while (streams.some(({ events }) => events.size !== 2) && Date.now() < deadline) await delay(20);
      const receivedBoth = streams.filter(({ events }) => events.size === 2).length;
      assert.equal(receivedBoth, 1000);
      runs.push({ round, stages, receivedBoth });
      process.stderr.write(`Run ${round}/${rounds} complete\n`);
    } finally {
      for (const stream of streams) stream.request.destroy();
      if (child.connected) child.send("stop");
    }
  }
  console.log(JSON.stringify({ node: process.version, arch: process.arch, platform: process.platform, runs }, null, 2));
}

(process.argv.includes("--server") ? serve() : benchmark()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (process.connected) process.disconnect();
});
