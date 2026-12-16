import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { pharmacyCoordinates } from "../src/members/domain/pharmacy-coordinates";
import { NestFactory } from "@nestjs/core";
import { KakaoPharmacySearch } from "../src/members/pharmacy-search/integrations/kakao-pharmacy-search";
import { MembersService } from "../src/members/application/members.service";
import { MEMBER_STORE, type MemberStore } from "../src/members/application/member-store";
import { BUSINESS_DOCUMENT_STORE } from "../src/members/pharmacy-signup/application/business-document-store";
import { PHARMACY_GEOCODER } from "../src/members/pharmacy-search/application/pharmacy-geocoder";
import { PharmacySearchController } from "../src/members/pharmacy-search/presentation/pharmacy-search.controller";
import { PharmacySignupController } from "../src/members/pharmacy-signup/presentation/pharmacy-signup.controller";
import { BusinessRegistrationOcr } from "../src/members/pharmacy-signup/integrations/business-registration-ocr";
import { NtsBusinessRegistration } from "../src/members/pharmacy-signup/integrations/nts-business-registration";
import { MembersRepository } from "../src/members/persistence/members.repository";
import { PostgresInventoryRepository } from "../src/inventory/shared/persistence/postgres-inventory.repository";
import { PostgresOrderRepository } from "../src/orders/persistence/postgres-order.repository";
import { ORDERS_USE_CASES } from "../src/orders/application/orders.service";
import { ProductInterestRepository } from "../src/catalog/product-interest/persistence/product-interest.repository";

async function readCoordinates(response: Response) {
  return z.object({ pharmacyCoordinates: pharmacyCoordinates.nullable() }).parse(await response.json()).pharmacyCoordinates;
}

const location = { latitude: 37.5665, longitude: 126.978 };

// Exercise the public endpoints with external verification and storage replaced.
// The real service, geocoder, input validation, and multipart parsing run together.
test("약국 가입: 검색 좌표·직접 입력·기존 요청·좌표 오류와 외부 장애", async (t) => {
  const oldKey = process.env.KAKAO_REST_API_KEY;
  process.env.KAKAO_REST_API_KEY = "test-key";
  t.after(() => {
    if (oldKey === undefined) delete process.env.KAKAO_REST_API_KEY;
    else process.env.KAKAO_REST_API_KEY = oldKey;
  });
  const realFetch = globalThis.fetch;
  let addressCalls = 0;
  let responseBody: unknown = { documents: [{ address_type: "ROAD_ADDR", x: "126.978", y: "37.5665" }] };
  let externalFailure = false;
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
    const url = new URL(String(args[0]));
    if (url.hostname !== "dapi.kakao.com") return realFetch(...args);
    assert.equal(new Headers(args[1]?.headers).get("authorization"), "KakaoAK test-key");
    if (url.pathname.endsWith("keyword.json")) {
      return Response.json({ documents: [{ id: "test", place_name: "검증약국", address_name: "주소", road_address_name: "서울특별시 중구 세종대로 110", x: "126.978", y: "37.5665" }] });
    }
    addressCalls++;
    assert.equal(url.searchParams.get("query"), "서울특별시 중구 세종대로 110");
    if (externalFailure) throw new Error("Network unavailable");
    return Response.json(responseBody);
  });
  const repository: MemberStore = {
    async create(id, email, pharmacyName, pharmacyAddress, _hash, _key, coordinates) {
      return { id, email, createdAt: new Date(), accountType: "pharmacy", pharmacyName,
        pharmacyAddress, pharmacyCoordinates: coordinates ?? null };
    },
    async hasBusinessDocument() { return false; },
    async credentials() { return undefined; },
    async createSession() {},
    async findBySession() { return undefined; },
    async deleteSession() {},
  };
  const app = await NestFactory.create({
    module: class CoordinatesTestModule {}, controllers: [PharmacySearchController, PharmacySignupController],
    providers: [MembersService, KakaoPharmacySearch,
      { provide: MEMBER_STORE, useValue: repository },
      { provide: PHARMACY_GEOCODER, useExisting: KakaoPharmacySearch },
      { provide: BUSINESS_DOCUMENT_STORE, useValue: { async save() {}, async remove() {} } },
      { provide: NtsBusinessRegistration, useValue: { async verify() {} } },
      ...[BusinessRegistrationOcr, MembersRepository, PostgresInventoryRepository, PostgresOrderRepository, ORDERS_USE_CASES,
        ProductInterestRepository]
        .map((provide) => ({ provide, useValue: {} })),
    ],
  }, { logger: false });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const base = await app.getUrl();
  const input = { email: "coordinates@example.test", password: "test-password", pharmacyName: "검증약국",
    pharmacyAddress: "서울특별시 중구 세종대로 110",
    business: { registrationNumber: "0000000000", openingDate: "2025-03-17", representativeName: "홍길동" } };
  const signup = (extra = {}) => realFetch(base + "/members/signup", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, ...extra }),
  });
  const search = await realFetch(base + "/members/pharmacies?query=검증약국");
  assert.deepEqual(z.array(z.object({ coordinates: pharmacyCoordinates })).parse(await search.json())[0].coordinates, location);
  const selected = await signup({ pharmacyCoordinates: location });
  assert.equal(selected.status, 201);
  assert.deepEqual(await readCoordinates(selected), location);
  assert.equal(addressCalls, 0);

  const manual = await signup();
  assert.equal(manual.status, 201);
  assert.deepEqual(await readCoordinates(manual), location);
  assert.equal(addressCalls, 1);

  const form = new FormData();
  form.set("registration", JSON.stringify(input));
  const multipart = await realFetch(base + "/members/signup", { method: "POST", body: form });
  assert.equal(multipart.status, 201);
  assert.deepEqual(await readCoordinates(multipart), location);

  for (const invalid of [{ latitude: 91, longitude: 127 }, { latitude: 37 }, { latitude: "37", longitude: 127 }]) {
    assert.equal((await signup({ pharmacyCoordinates: invalid })).status, 400);
  }
  responseBody = { documents: [] };
  assert.equal(await readCoordinates(await signup()), null);
  responseBody = { documents: [{ address_type: "ROAD", x: "127", y: "37" }] };
  assert.equal(await readCoordinates(await signup()), null);
  responseBody = { documents: [{ address_type: "ROAD_ADDR", x: "", y: "" }] };
  assert.equal(await readCoordinates(await signup()), null);
  responseBody = { documents: [
    { address_type: "ROAD_ADDR", x: "127", y: "37" },
    { address_type: "ROAD_ADDR", x: "128", y: "36" },
  ] };
  assert.equal(await readCoordinates(await signup()), null);
  externalFailure = true;
  const failedLookup = await signup();
  assert.equal(failedLookup.status, 201);
  assert.equal(await readCoordinates(failedLookup), null);
  delete process.env.KAKAO_REST_API_KEY;
  assert.equal(await readCoordinates(await signup()), null);
});
