type ReturnPath = "/pharmacy-returns" | "/company-returns" | "/company-return-pickup";

export async function returnApi<T>(
  path: ReturnPath,
  options: { signal?: AbortSignal; orderId?: string; body?: object } = {},
): Promise<T> {
  const { signal, orderId, body } = options;
  const query = orderId ? `?${new URLSearchParams({ orderId })}` : "";
  const response = await fetch(`/api/members${path}${query}`, {
    cache: "no-store",
    signal,
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (response.status === 401 && !signal?.aborted) {
    window.location.replace(path.startsWith("/company-") ? "/account?accountType=company" : "/account");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof result?.message === "string" ? result.message : "반품 정보를 처리하지 못했습니다.");
  }
  return result as T;
}
