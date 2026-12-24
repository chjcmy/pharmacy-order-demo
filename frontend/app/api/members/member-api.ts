import { type NextRequest, NextResponse } from "next/server";

export const sessionCookie = "onyu_member_session";
export const noStore = { "Cache-Control": "no-store" };

export function message(status: number, text: string) {
  return NextResponse.json({ message: text }, { status, headers: noStore });
}

export function cookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:",
    path: "/api/members",
  };
}

type MemberAction = "pharmacy-order-export" | "payment-prepare" | "payment-confirm" | "signup" | "login" | "demo-login" | "me" | "company-products" | "company-offers" |
  "company-orders" | "company-ship-order" | "admin-overview" | "logout" | "pharmacies" | "business-document" |
  "company-returns" | "company-return-pickup" | "pharmacy-returns" | "admin-product-interest" | "pharmacy-product-interest" |
  "pharmacy-product-registration-requests" | "admin-product-registration-requests" |
  "pharmacy-orders" | "pharmacy-order-analysis" | "pharmacy-inventory" | "pharmacy-receive-order" | "pharmacy-stock" |
  "pharmacy-cancel-order" | "company-cancel-order" | "company-return-shipment" | "company-offer-availability" | "company-offer-stock" | "company-offer-photo" | "company-offer-price";

export async function forward(action: MemberAction, init: RequestInit, query?: URLSearchParams, orderId?: string) {
  const springOrigin = action === "payment-prepare" ? process.env.ONYU_SPRING_ORIGIN : undefined;
  const origin = springOrigin || process.env.API_ORIGIN || "http://127.0.0.1:4100";
  let path = `/members/${action}`;
  if (action === "pharmacy-orders" && init.method !== "POST") {
    path = orderId ? `/orders/${orderId}` : "/orders";
  }
  if (action === "pharmacy-order-analysis") path = `/orders/${orderId}/analysis`;
  const url = new URL(path, origin);
  if (query) url.search = query.toString();
  const debugOrder = process.env.NODE_ENV === "development" && process.env.PHARMACY_ORDER_DEBUG === "1" &&
    origin === "http://127.0.0.1:14110" && action === "pharmacy-orders" && init.method === "POST";
  const timeout = debugOrder ? 900_000 : action === "business-document" ? 70_000 : action === "signup" ? 25_000
    : action === "payment-confirm" ? 35_000 : action === "company-offer-photo" ? 20_000 : 8000;
  return fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
}

export async function forwardJson(response: Response) {
  return NextResponse.json(await response.json(), { status: response.status, headers: noStore });
}

export async function loginResponse(request: NextRequest, upstream: Response) {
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

export function memberRequestHost(request: NextRequest) {
  const host = request.headers.get("host");
  return host && request.headers.get("origin") === `${request.nextUrl.protocol}//${host}` ? host : null;
}
