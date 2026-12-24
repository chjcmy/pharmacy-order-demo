import { type NextRequest, NextResponse } from "next/server";

// Amplify Hosting에서는 외부 주소로의 rewrite가 동작하지 않아
// 카탈로그 조회만 라우트 핸들러에서 백엔드로 전달한다.
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const springOrigin = path.length === 1 && path[0] === "drug-products"
    ? process.env.ONYU_SPRING_ORIGIN : undefined;
  const origin = springOrigin || process.env.API_ORIGIN || "http://127.0.0.1:4100";
  const url = new URL("/catalog/" + path.join("/"), origin);
  url.search = request.nextUrl.searchParams.toString();
  try {
    const upstream = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return NextResponse.json(await upstream.json(), {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ message: "품목을 조회하지 못했습니다." }, { status: 503 });
  }
}
