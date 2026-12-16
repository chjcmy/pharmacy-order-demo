import type { NextRequest } from "next/server";
import { forward, forwardJson, message, sessionCookie } from "../member-api";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return message(401, "로그인이 필요합니다.");

  try {
    return await forwardJson(await forward("me", { headers: { Authorization: `Bearer ${token}` } }));
  } catch {
    return message(503, "회원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
