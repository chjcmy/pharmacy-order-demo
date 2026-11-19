import { NextRequest, NextResponse } from "next/server";

const sessionCookie = "onyu_member_session";
const noStore = { "Cache-Control": "no-store" };

function message(status: number, text: string) {
  return NextResponse.json({ message: text }, { status, headers: noStore });
}

function cookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:",
    path: "/api/members",
  };
}

type MemberAction = "signup" | "login" | "demo-login" | "me" | "company-products" | "company-offers" |
  "company-orders" | "company-ship-order" | "admin-overview" | "logout" | "pharmacies" | "business-document" |
  "pharmacy-orders" | "pharmacy-inventory" | "pharmacy-receive-order" | "pharmacy-stock";

async function forward(action: MemberAction, init: RequestInit, query?: URLSearchParams) {
  const origin = process.env.API_ORIGIN || "http://127.0.0.1:4100";
  const url = new URL(`/members/${action}`, origin);
  if (query) url.search = query.toString();
  return fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(action === "business-document" ? 70_000 : action === "signup" ? 25_000 : 8000),
  });
}

async function forwardJson(response: Response) {
  return NextResponse.json(await response.json(), { status: response.status, headers: noStore });
}

async function loginResponse(request: NextRequest, upstream: Response) {
  if (!upstream.ok) return forwardJson(upstream);
  const { token, expiresAt } = await upstream.json();
  const expires = new Date(expiresAt);
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      !Number.isFinite(expires.getTime()) || expires.getTime() <= Date.now()) {
    return message(502, "로그인 정보를 확인하지 못했습니다.");
  }
  const response = NextResponse.json({ expiresAt }, { headers: noStore });
  response.cookies.set(sessionCookie, token, { ...cookieOptions(request), expires });
  return response;
}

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
  if (action !== "me" && action !== "company-offers" && action !== "company-products" &&
      action !== "company-orders" && action !== "admin-overview" && action !== "pharmacy-inventory") {
    return message(404, "요청한 회원 기능을 찾을 수 없습니다.");
  }

  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return message(401, "로그인이 필요합니다.");

  try {
    return await forwardJson(await forward(action, { headers: { Authorization: `Bearer ${token}` } },
      action === "pharmacy-inventory" ? request.nextUrl.searchParams : undefined));
  } catch {
    return message(503, "회원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function POST(request: NextRequest, context: RouteContext<"/api/members/[action]">) {
  const { action } = await context.params;
  const authenticatedWrite = action === "company-offers" || action === "company-ship-order" ||
    action === "pharmacy-orders" || action === "pharmacy-receive-order" || action === "pharmacy-stock";
  if (action !== "signup" && action !== "login" && action !== "demo-login" &&
      action !== "logout" && action !== "business-document" && !authenticatedWrite) {
    return message(404, "요청한 회원 기능을 찾을 수 없습니다.");
  }
  const host = request.headers.get("host");
  if (!host || request.headers.get("origin") !== `${request.nextUrl.protocol}//${host}`) {
    return message(403, "회원 요청은 작업 화면에서 다시 시도해 주세요.");
  }

  try {
    if (action === "demo-login") {
      if (process.env.NODE_ENV !== "development" || !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host)) {
        return message(404, "테스트 로그인을 사용할 수 없어요.");
      }
      const query = new URLSearchParams();
      const accountType = request.nextUrl.searchParams.get("accountType");
      if (accountType !== null) query.set("accountType", accountType);
      return await loginResponse(request, await forward(action, { method: "POST" }, query));
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (action === "business-document" || (action === "signup" && contentType.startsWith("multipart/form-data;"))) {
      if (!contentType.startsWith("multipart/form-data;") || !request.body) {
        return message(415, "사업자등록증 PDF를 선택해 주세요.");
      }
      const limit = 5 * 1024 * 1024 + 8192;
      const reader = request.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return message(413, "5MB 이하 PDF를 선택해 주세요.");
        }
        chunks.push(new Uint8Array(value));
      }
      return await forwardJson(await forward(action, {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: new Blob(chunks),
      }));
    }

    if (action === "logout") {
      const token = request.cookies.get(sessionCookie)?.value;
      if (token) {
        const upstream = await forward("logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!upstream.ok && upstream.status !== 401) return await forwardJson(upstream);
      }
      const response = new NextResponse(null, { status: 204, headers: noStore });
      response.cookies.set(sessionCookie, "", { ...cookieOptions(request), maxAge: 0 });
      return response;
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
    if (action === "pharmacy-orders") {
      const key = request.headers.get("idempotency-key");
      if (key) headers["Idempotency-Key"] = key;
    }
    const upstream = await forward(action, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (action === "signup" || authenticatedWrite) return await forwardJson(upstream);
    return await loginResponse(request, upstream);
  } catch {
    return message(503, "회원 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
