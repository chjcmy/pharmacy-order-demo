import type { NextRequest } from "next/server";
import { adminDemoCredentials } from "../admin-demo";
import { forward, forwardJson, loginResponse, memberRequestHost, message, noStore, sessionCookie } from "../member-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/members/[action]">) {
  const { action } = await context.params;
  if (action === "pharmacies") {
    const query = request.nextUrl.searchParams.get("query")?.trim() ?? "";
    if (!query || query.length > 100) return message(400, "검색할 약국 이름을 확인해 주세요.");
    try {
      return await forwardJson(await forward(action, {}, new URLSearchParams({ query })));
    } catch {
      return message(503, "약국을 검색하지 못했습니다. 다시 검색하거나 주소를 직접 입력해 주세요.");
    }
  }
  if (action !== "company-offers" && action !== "company-products" &&
      action !== "company-orders" && action !== "admin-overview" && action !== "pharmacy-inventory" && action !== "pharmacy-orders" &&
      action !== "pharmacy-returns" && action !== "company-returns" && action !== "admin-product-interest" &&
      action !== "admin-product-registration-requests") {
    return message(404, "요청한 회원 기능을 찾을 수 없습니다.");
  }

  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return message(401, "로그인이 필요합니다.");

  const orderId = action === "pharmacy-orders" ? request.nextUrl.searchParams.get("orderId") : null;
  if (orderId !== null && !/^[0-9a-f-]{36}$/i.test(orderId)) return message(400, "주문 번호를 확인해 주세요.");

  try {
    return await forwardJson(await forward(action, { headers: { Authorization: `Bearer ${token}` } },
      action === "pharmacy-inventory" || action === "pharmacy-returns" || action === "admin-product-interest"
        ? request.nextUrl.searchParams : undefined, orderId ?? undefined));
  } catch {
    return message(503, "회원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function POST(request: NextRequest, context: RouteContext<"/api/members/[action]">) {
  const { action } = await context.params;
  const photoUpload = action === "company-offer-photo";
  const authenticatedWrite = action === "payment-prepare" || action === "payment-confirm" || photoUpload || action === "company-offers" || action === "company-offer-availability" || action === "company-offer-stock" || action === "company-offer-price" ||
    action === "company-ship-order" || action === "company-cancel-order" ||
    action === "company-returns" || action === "company-return-pickup" || action === "pharmacy-returns" ||
    action === "pharmacy-orders" || action === "pharmacy-order-analysis" || action === "pharmacy-receive-order" || action === "pharmacy-stock" ||
    action === "pharmacy-cancel-order" || action === "company-return-shipment" || action === "pharmacy-product-interest" ||
    action === "pharmacy-product-registration-requests";
  if (action !== "signup" && action !== "demo-login" &&
      action !== "business-document" && !authenticatedWrite) {
    return message(404, "요청한 회원 기능을 찾을 수 없습니다.");
  }
  const host = memberRequestHost(request);
  if (!host) {
    return message(403, "회원 요청은 작업 화면에서 다시 시도해 주세요.");
  }

  try {
    if (action === "demo-login") {
      const demoLoginEnabled = process.env.DEMO_LOGIN_ENABLED === "true" ||
        (process.env.NODE_ENV === "development" && /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host));
      if (!demoLoginEnabled) {
        return message(404, "테스트 로그인을 사용할 수 없어요.");
      }
      const query = new URLSearchParams();
      const accountType = request.nextUrl.searchParams.get("accountType");
      if (accountType === "admin") {
        const credentials = adminDemoCredentials();
        if (!credentials) return message(404, "관리자 테스트 로그인을 사용할 수 없어요.");
        const upstream = await forward("login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        });
        return await loginResponse(request, upstream);
      }
      if (accountType !== null) query.set("accountType", accountType);
      return await loginResponse(request, await forward(action, { method: "POST" }, query));
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (photoUpload || action === "business-document" || (action === "signup" && contentType.startsWith("multipart/form-data;"))) {
      if (!contentType.startsWith("multipart/form-data;") || !request.body) {
        return message(415, photoUpload ? "판매 품목 사진을 선택해 주세요." : "사업자등록증 PDF를 선택해 주세요.");
      }
      const token = photoUpload ? request.cookies.get(sessionCookie)?.value : undefined;
      if (photoUpload && !token) return message(401, "로그인이 필요합니다.");
      const limit = (photoUpload ? 2 : 5) * 1024 * 1024 + 8192;
      const reader = request.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return message(413, photoUpload ? "2MB 이하 사진을 선택해 주세요." : "5MB 이하 PDF를 선택해 주세요.");
        }
        chunks.push(new Uint8Array(value));
      }
      return await forwardJson(await forward(action, {
        method: "POST",
        headers: { "Content-Type": contentType, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: new Blob(chunks),
      }));
    }

    if (contentType.split(";")[0].trim() !== "application/json") return message(415, "JSON 요청이 필요합니다.");
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return message(400, "회원 정보를 확인해 주세요.");
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authenticatedWrite) {
      const token = request.cookies.get(sessionCookie)?.value;
      if (!token) return message(401, "로그인이 필요합니다.");
      headers.Authorization = `Bearer ${token}`;
    }
    if (action === "payment-prepare" || action === "pharmacy-orders") {
      const key = request.headers.get("idempotency-key");
      if (key) headers["Idempotency-Key"] = key;
    }
    if (action === "pharmacy-order-analysis") {
      if (typeof body.orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.orderId)) {
        return message(400, "주문 번호를 확인해 주세요.");
      }
      return await forwardJson(await forward(action, { method: "POST", headers }, undefined, body.orderId));
    }
    const upstream = await forward(action, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (action === "pharmacy-product-registration-requests" && upstream.status === 201) {
      return new Response(null, { status: 201, headers: noStore });
    }
    return await forwardJson(upstream);
  } catch {
    return message(503, "회원 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
