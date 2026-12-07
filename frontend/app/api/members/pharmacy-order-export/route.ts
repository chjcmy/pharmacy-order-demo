import { orderExportDateRange } from "../../../../lib/order-export-date-range";
import type { NextRequest } from "next/server";
import { forward, forwardJson, message, noStore, sessionCookie } from "../member-api";

const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return message(401, "로그인이 필요합니다.");

  const range = orderExportDateRange.safeParse({
    from: request.nextUrl.searchParams.get("from"),
    to: request.nextUrl.searchParams.get("to"),
  });
  if (!range.success) return message(400, "접수 시작일과 종료일을 확인해 주세요.");
  const { from, to } = range.data;

  try {
    const upstream = await forward("pharmacy-order-export", {
      headers: { Authorization: `Bearer ${token}`, Accept: workbookType },
    }, new URLSearchParams({ from, to }));
    if (upstream.status === 404) return message(503, "Excel 다운로드 서버가 아직 연결되지 않았어요.");
    if (!upstream.ok) return await forwardJson(upstream);
    if (upstream.headers.get("content-type")?.split(";")[0] !== workbookType || !upstream.body)
      return message(502, "Excel 파일 응답을 확인할 수 없어요.");
    return new Response(upstream.body, { headers: {
      ...noStore,
      "Content-Type": workbookType,
      "Content-Disposition": `attachment; filename="onyu-orders-${from}_${to}.xlsx"`,
    } });
  } catch {
    return message(503, "Excel 다운로드 요청을 처리하지 못했어요.");
  }
}
