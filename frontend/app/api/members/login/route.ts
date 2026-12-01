import type { NextRequest } from "next/server";
import { forward, loginResponse, memberRequestHost, message } from "../member-api";

export async function POST(request: NextRequest) {
  if (!memberRequestHost(request)) return message(403, "회원 요청은 작업 화면에서 다시 시도해 주세요.");

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";")[0].trim() !== "application/json") return message(415, "JSON 요청이 필요합니다.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return message(400, "회원 정보를 확인해 주세요.");
  }

  try {
    const upstream = await forward("login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return await loginResponse(request, upstream);
  } catch {
    return message(503, "회원 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
