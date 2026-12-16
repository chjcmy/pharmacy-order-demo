import { type NextRequest, NextResponse } from "next/server";
import { cookieOptions, forward, forwardJson, memberRequestHost, message, noStore, sessionCookie } from "../member-api";

export async function POST(request: NextRequest) {
  if (!memberRequestHost(request)) return message(403, "회원 요청은 작업 화면에서 다시 시도해 주세요.");

  try {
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
  } catch {
    return message(503, "회원 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
