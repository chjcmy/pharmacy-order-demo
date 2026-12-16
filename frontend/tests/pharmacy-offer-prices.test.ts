import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import test, { type TestContext } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../app/api/members/pharmacy-offer-prices/route";

const testSession = "a".repeat(43);
const offerId = "11111111-1111-4111-8111-111111111111";
const anotherOfferId = "22222222-2222-4222-8222-222222222222";
const testOptions = { timeout: 5_000 };

function request(offerIds?: string, authenticated = true, signal?: AbortSignal) {
  const url = new URL("http://localhost/api/members/pharmacy-offer-prices");
  if (offerIds) url.searchParams.set("offerIds", offerIds);
  return new NextRequest(url, {
    headers: authenticated ? { Cookie: `onyu_member_session=${testSession}` } : {},
    signal,
  });
}

async function useUpstream(t: TestContext, listener: RequestListener) {
  const server = createServer(listener);
  const previousOrigin = process.env.API_ORIGIN;
  t.after(async () => {
    if (previousOrigin === undefined) delete process.env.API_ORIGIN;
    else process.env.API_ORIGIN = previousOrigin;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  process.env.API_ORIGIN = origin;
  return origin;
}

async function readEvent(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const decoder = new TextDecoder();
  let event = "";
  while (!event.endsWith("\n\n")) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false, "expected a complete SSE event before the stream ended");
    event += decoder.decode(chunk.value, { stream: true });
  }
  return event;
}

test("requires a session cookie and offer IDs before contacting the upstream", testOptions, async (t) => {
  let upstreamRequests = 0;
  await useUpstream(t, (_, response) => {
    upstreamRequests++;
    response.writeHead(500).end();
  });

  assert.equal((await GET(request(offerId, false))).status, 401);
  assert.equal((await GET(request())).status, 400);
  assert.equal(upstreamRequests, 0);
});

test("forwards scoped IDs and the session as a bearer token, and closes upstream on abort", testOptions, async (t) => {
  const firstEvent = `event: offer-price\ndata: {"offerId":"${offerId}","unitPriceKrw":5000}\n\n`;
  const nextEvent = `event: offer-price\ndata: {"offerId":"${offerId}","unitPriceKrw":5500}\n\n`;
  const connected = Promise.withResolvers<{
    url: string | undefined;
    authorization: string | undefined;
    accept: string | undefined;
    sendPriceChange: () => void;
  }>();
  const closed = Promise.withResolvers<void>();
  const origin = await useUpstream(t, (incoming, response) => {
    response.once("close", () => closed.resolve());
    response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
    response.write(firstEvent);
    connected.resolve({
      url: incoming.url,
      authorization: incoming.headers.authorization,
      accept: incoming.headers.accept,
      sendPriceChange: () => { response.write(nextEvent); },
    });
  });

  const controller = new AbortController();
  const response = await GET(request(`${offerId},${anotherOfferId}`, true, controller.signal));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  assert.equal(response.headers.get("Cache-Control"), "no-store, no-transform");
  assert.equal(response.headers.get("X-Accel-Buffering"), "no");
  const forwarded = await connected.promise;
  const upstreamUrl = new URL(forwarded.url ?? "", origin);
  assert.equal(upstreamUrl.pathname, "/members/pharmacy-offer-prices");
  assert.equal(upstreamUrl.searchParams.get("offerIds"), `${offerId},${anotherOfferId}`);
  assert.equal(forwarded.authorization, `Bearer ${testSession}`);
  assert.equal(forwarded.accept, "text/event-stream");

  assert.ok(response.body);
  const reader = response.body.getReader();
  assert.equal(await readEvent(reader), firstEvent);
  forwarded.sendPriceChange();
  assert.equal(await readEvent(reader), nextEvent);

  controller.abort();
  await closed.promise;
});

test("preserves a forbidden upstream status and rejects a non-SSE success response", testOptions, async (t) => {
  let status = 403;
  await useUpstream(t, (_, response) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ message: "상세한 업스트림 오류" }));
  });

  const forbidden = await GET(request(offerId));
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { message: "가격 알림에 연결하지 못했습니다." });

  status = 200;
  const invalid = await GET(request(offerId));
  assert.equal(invalid.status, 502);
  assert.equal(invalid.headers.get("Cache-Control"), "no-store");
});
