import type { NextRequest } from "next/server";
import { message, sessionCookie } from "../member-api";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return message(401, "로그인이 필요합니다.");

  const offerIds = request.nextUrl.searchParams.get("offerIds");
  if (!offerIds) return message(400, "판매 품목을 선택해 주세요.");

  const url = new URL("/members/pharmacy-offer-prices", process.env.API_ORIGIN || "http://127.0.0.1:4100");
  url.searchParams.set("offerIds", offerIds);
  const handshake = new AbortController();
  const timeout = setTimeout(() => handshake.abort(), 8000);
  try {
    const upstream = await fetch(url, {
      headers: { Accept: "text/event-stream", Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, handshake.signal]),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return message(upstream.status, "가격 알림에 연결하지 못했습니다.");
    }
    if (!upstream.body || upstream.headers.get("content-type")?.split(";")[0].trim() !== "text/event-stream") {
      await upstream.body?.cancel();
      return message(502, "가격 알림 응답을 확인하지 못했습니다.");
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch {
    return message(503, "가격 알림에 연결하지 못했습니다.");
  } finally {
    clearTimeout(timeout);
  }
}
