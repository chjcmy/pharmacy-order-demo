import { SettledOrderTestController } from "./support/settled-order-test.controller";
import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NestFactory } from "@nestjs/core";
import OpenAI from "openai";
import { SqliteTestStore as Store } from "./support/sqlite-test-store";
import { ORDERS_USE_CASES } from "../src/orders/application/orders.service";
import { INVENTORY_USE_CASES } from "../src/inventory/supplier-inventory/application/inventory-use-cases";
import { OpenAiAnalysisModel } from "../src/analysis/order-analysis/integrations/openai-analysis-model";
import { AnalysisService } from "../src/analysis/order-analysis/application/analysis.service";
import { MembersService } from "../src/members/application/members.service";
import { OrdersController } from "../src/orders/order-placement/presentation/orders.controller";
import { InventoryController } from "../src/inventory/supplier-inventory/presentation/inventory.controller";
import { AnalysisController } from "../src/analysis/order-analysis/presentation/analysis.controller";

function withStore(run: (s: Store) => void) {
  const s = new Store(":memory:");
  try {
    run(s);
  } finally {
    s.close();
  }
}
const create = (s: Store, quantity = 3, key = randomUUID()) =>
  s.createOrder({ itemId: "item-001", quantity }, key);

test("2개 재고에 3개 발주: 실패 사유와 시각 저장, 재고 유지", () =>
  withStore((s) => {
    const o = create(s);
    assert.equal(o.status, "FAILED");
    assert.equal(o.stockAtDecision, 2);
    assert.equal(o.reasonCode, "INSUFFICIENT_STOCK");
    assert.match(o.reason, /2개.*3개/);
    assert.ok(!Number.isNaN(Date.parse(o.processedAt)));
    assert.deepEqual(
      o.events.map((e) => e.type),
      ["REQUESTED", "FAILED"],
    );
    assert.deepEqual(s.order(o.id), o);
    assert.equal(s.inventory("item-001").stock, 2);
  }));

test("동일 요청 재전송은 같은 주문을 반환하고 재고를 한 번만 차감", () =>
  withStore((s) => {
    const key = randomUUID(),
      first = create(s, 1, key),
      second = create(s, 1, key);
    assert.equal(first.status, "ACCEPTED");
    assert.equal(first.id, second.id);
    assert.equal(s.inventory("item-001").stock, 1);
    assert.equal(s.orders().length, 1);
    assert.throws(() => create(s, 2, key), /같은 요청 키/);
  }));

test("재고 경계와 후속 발주: 음수 재고를 만들지 않음", () =>
  withStore((s) => {
    assert.equal(create(s, 2).status, "ACCEPTED");
    assert.equal(create(s, 1).status, "FAILED");
    assert.equal(s.inventory("item-001").stock, 0);
  }));

test("잘못된 수량·품목·재발주 요청은 저장과 재고에 영향 없음", () =>
  withStore((s) => {
    for (const n of [0, -1, 1.5, NaN, Infinity, 10001])
      assert.throws(() => create(s, n));
    assert.throws(() =>
      s.createOrder({ itemId: "missing", quantity: 1 }, randomUUID()),
    );
    const accepted = create(s, 1);
    assert.throws(() =>
      s.createOrder(
        { itemId: "item-001", quantity: 1, parentOrderId: accepted.id },
        randomUUID(),
      ),
    );
    assert.equal(s.orders().length, 1);
    assert.equal(s.inventory("item-001").stock, 1);
  }));

test("입고 후 재발주도 서버가 재판정하고 원주문은 유지", () =>
  withStore((s) => {
    const original = create(s);
    s.setDemoStock("item-001", 7);
    const retry = s.createOrder(
      { itemId: "item-001", quantity: 3, parentOrderId: original.id },
      randomUUID(),
    );
    assert.equal(retry.status, "ACCEPTED");
    assert.equal(retry.stockAtDecision, 7);
    assert.equal(s.inventory("item-001").stock, 4);
    assert.deepEqual(s.order(original.id), original);
  }));

test("파일 DB를 다시 열어도 주문과 현재 재고 보존", () => {
  const directory = mkdtempSync(join(tmpdir(), "pharmacy-test-"));
  let s: Store | undefined;
  try {
    s = new Store(join(directory, "db.sqlite"));
    const o = create(s);
    s.setDemoStock("item-001", 7);
    s.close();
    s = new Store(join(directory, "db.sqlite"));
    assert.deepEqual(s.order(o.id), o);
    assert.equal(s.inventory("item-001").stock, 7);
  } finally {
    s?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("규칙 기반 설명은 과거 2개와 현재 7개를 구분하며 쓰기 없음", async () => {
  const s = new Store(":memory:");
  try {
    const o = create(s);
    s.setDemoStock("item-001", 7);
    const result = await new AnalysisService(s).analyze(o.id, "test-pharmacy");
    assert.equal(result.mode, "demo");
    assert.match(result.summary, /당시.*2개/);
    assert.match(result.summary, /현재.*7개/);
    assert.equal(result.evidence.order.stockAtDecision, 2);
    assert.equal(result.evidence.inventory.stock, 7);
    assert.deepEqual(
      result.toolTrace.map((t) => t.name),
      ["get_order_history", "get_current_inventory"],
    );
    assert.deepEqual(s.order(o.id), o);
    assert.equal(s.orders().length, 1);
    assert.equal(s.inventory("item-001").stock, 7);
  } finally {
    s.close();
  }
});

test("분석 이후 재고 감소 시 재발주는 최신 재고 기준으로 실패", async () => {
  const s = new Store(":memory:");
  try {
    const o = create(s);
    s.setDemoStock("item-001", 7);
    await new AnalysisService(s).analyze(o.id, "test-pharmacy");
    s.setDemoStock("item-001", 1);
    const retry = s.createOrder(
      { itemId: o.itemId, quantity: 3, parentOrderId: o.id },
      randomUUID(),
    );
    assert.equal(retry.status, "FAILED");
    assert.equal(retry.stockAtDecision, 1);
  } finally {
    s.close();
  }
});

test("AI 모드는 두 조회 도구의 실제 DB 결과를 모델에 반환", async () => {
  const s = new Store(":memory:");
  try {
    const o = create(s);
    s.setDemoStock("item-001", 7);
    let round = 0;
    const client = {
      responses: {
        create: async (request: {
          input: { type?: string; output?: string }[];
          tool_choice: string;
          tools: { name: string }[];
        }) => {
          assert.deepEqual(
            request.tools.map((t) => t.name),
            ["get_order_history", "get_current_inventory"],
          );
          round++;
          if (round < 3)
            return {
              output: [
                {
                  type: "function_call",
                  name:
                    round === 1 ? "get_order_history" : "get_current_inventory",
                  call_id: `call-${round}`,
                  arguments: "{}",
                },
              ],
            };
          const evidence = request.input
            .filter((i) => i.type === "function_call_output")
            .map((i) => JSON.parse(i.output!));
          assert.equal(evidence[0].stockAtDecision, 2);
          assert.equal(evidence[1].stock, 7);
          assert.equal(request.tool_choice, "none");
          return {
            status: "completed",
            output: [],
            output_text: JSON.stringify({
              summary: "당시 재고 2개, 요청 3개로 실패. 현재 재고는 7개입니다.",
              nextAction: "운영자가 재발주를 결정하세요.",
            }),
          };
        },
      },
    } as unknown as OpenAI;
    const result = await new AnalysisService(s, new OpenAiAnalysisModel(client)).analyze(o.id, "test-pharmacy");
    assert.equal(result.mode, "ai");
    assert.equal(round, 3);
    assert.equal(result.toolTrace.length, 2);
    assert.equal(s.orders().length, 1);
    assert.equal(s.inventory("item-001").stock, 7);
  } finally {
    s.close();
  }
});

test("AI 실패·미조회 답변·쓰기 도구·과도한 반복은 실패로 표시하고 주문을 유지", async () => {
  const s = new Store(":memory:");
  try {
    const o = create(s);
    for (const produce of [
      async () => {
        throw new Error("provider unavailable");
      },
      async () => ({ output: [], output_text: "근거 없이 성공했습니다." }),
      async () => ({
        output: [
          {
            type: "function_call",
            name: "create_order",
            call_id: "bad",
            arguments: "{}",
          },
        ],
      }),
      async () => ({
        output: [
          {
            type: "function_call",
            name: "get_order_history",
            call_id: "repeat",
            arguments: "{}",
          },
        ],
      }),
    ]) {
      const client = { responses: { create: produce } } as unknown as OpenAI;
      await assert.rejects(
        () => new AnalysisService(s, new OpenAiAnalysisModel(client)).analyze(o.id, "test-pharmacy"),
        /AI 분석을 완료하지 못했습니다/,
      );
    }
    assert.equal(s.orders().length, 1);
    assert.equal(s.inventory("item-001").stock, 2);
  } finally {
    s.close();
  }
});

test("HTTP 통합: 유효성 검사, 멱등 처리, 재고 변경, 분석, 동시 발주", async () => {
  const s = new Store(":memory:");
  const app = await NestFactory.create(
    {
      module: class TestApp {},
      controllers: [SettledOrderTestController, OrdersController, InventoryController, AnalysisController],
      providers: [
        { provide: ORDERS_USE_CASES, useValue: s },
        { provide: INVENTORY_USE_CASES, useValue: s },
        { provide: AnalysisService, useValue: new AnalysisService(s) },
        {
          provide: MembersService,
          useValue: { pharmacyId: (token: string) => token },
        },
      ],
    },
    { logger: false },
  );
  await app.listen(0, "127.0.0.1");
  try {
    const url = await app.getUrl();
    const pharmacyA = { Authorization: `Bearer ${"a".repeat(43)}` };
    const pharmacyB = { Authorization: `Bearer ${"b".repeat(43)}` };
    const post = (path: string, body?: unknown, key: string = randomUUID(), session: Record<string, string> = pharmacyA) =>
      fetch(`${url}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "idempotency-key": key, ...session },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    assert.equal((await post("/orders", { itemId: "item-001", quantity: 1 })).status, 404);
    for (const body of [
      { itemId: "item-001", quantity: "3" },
      { itemId: "item-001", quantity: 0 },
      { itemId: "item-001", quantity: 3, stock: 100 },
    ])
      assert.equal((await post("/test-settled-orders", body)).status, 400);
    assert.equal(
      (await post("/test-settled-orders", { itemId: "item-001", quantity: 3 }, "bad-key"))
        .status,
      400,
    );
    const key = randomUUID();
    const result = await post(
      "/test-settled-orders",
      { itemId: "item-001", quantity: 3 },
      key,
    );
    assert.equal(result.status, 201);
    const o = (await result.json()) as { id: string; status: string };
    assert.equal(o.status, "FAILED");
    const duplicate = (await (
      await post("/test-settled-orders", { itemId: "item-001", quantity: 3 }, key)
    ).json()) as { id: string };
    assert.equal(duplicate.id, o.id);
    assert.equal(
      (await post("/test-settled-orders", { itemId: "item-001", quantity: 2 }, key)).status,
      409,
    );
    await post("/demo/inventory/item-001", { stock: 7 });
    const analysis = (await (
      await post(`/orders/${o.id}/analysis`)
    ).json()) as { evidence: { inventory: { stock: number } } };
    assert.equal(analysis.evidence.inventory.stock, 7);
    await post("/demo/inventory/item-001", { stock: 2 });
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        post("/test-settled-orders", { itemId: "item-001", quantity: 1 }).then(
          (r) => r.json() as Promise<{ status: string }>,
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === "ACCEPTED").length, 2);
    assert.equal(s.inventory("item-001").stock, 0);
    const getOrders = async (headers: Record<string, string>) => {
      const response = await fetch(`${url}/orders`, { headers });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      return (await response.json()) as { id: string }[];
    };
    const other = await post("/test-settled-orders", { itemId: "item-002", quantity: 1 }, randomUUID(), pharmacyB);
    assert.equal(other.status, 201);
    const otherOrder = (await other.json()) as { id: string };
    assert.equal((await getOrders(pharmacyA)).some(({ id }) => id === o.id), true);
    assert.equal((await getOrders(pharmacyA)).some(({ id }) => id === otherOrder.id), false);
    assert.deepEqual((await getOrders(pharmacyB)).map(({ id }) => id), [otherOrder.id]);
    assert.equal((await fetch(`${url}/orders`)).status, 401);
    assert.equal((await post("/test-settled-orders", { itemId: "item-002", quantity: 1 }, randomUUID(), {})).status, 401);
    assert.equal((await fetch(`${url}/orders/${o.id}`)).status, 401);
    assert.equal((await fetch(`${url}/orders/${o.id}`, { headers: pharmacyA })).status, 200);
    assert.equal((await fetch(`${url}/orders/${o.id}`, { headers: pharmacyB })).status, 404);
    assert.equal((await fetch(`${url}/orders/${o.id}/supplier-offers`, { headers: pharmacyB })).status, 404);
    assert.equal((await post(`/orders/${o.id}/analysis`, undefined, randomUUID(), pharmacyB)).status, 404);
    assert.equal((await post("/test-settled-orders", {
      itemId: "item-001", quantity: 1, parentOrderId: o.id,
    }, randomUUID(), pharmacyB)).status, 404);
  } finally {
    await app.close();
    s.close();
  }
});
