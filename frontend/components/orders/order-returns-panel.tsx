import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { OrderDetail, OrderReturn } from "../../types/api";
import { returnApi } from "./return-api";
import ReturnProgress from "./return-progress";

export default function OrderReturnsPanel({ order, disabled }: { order: OrderDetail; disabled: boolean }) {
  const [returns, setReturns] = useState<OrderReturn[]>();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef<{ quantity: number; reason: string; key: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const data = await returnApi<OrderReturn[]>("/pharmacy-returns", { orderId: order.id, signal });
      if (!signal?.aborted) setReturns(data);
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "반품 이력을 불러오지 못했습니다.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [order.id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const remaining = returns === undefined ? 0 : order.quantity - returns.reduce((sum, item) => sum + item.quantity, 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || disabled) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const quantity = Number(form.get("quantity"));
    const reason = String(form.get("reason") ?? "").trim();
    if (!reason) {
      setError("반품 사유를 입력해 주세요.");
      return;
    }
    if (request.current?.quantity !== quantity || request.current.reason !== reason) {
      request.current = { quantity, reason, key: crypto.randomUUID() };
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const item = await returnApi<OrderReturn>("/pharmacy-returns", {
        body: { orderId: order.id, requestKey: request.current.key, quantity, reason },
      });
      setReturns((current) => [item, ...(current ?? []).filter(({ id }) => id !== item.id)]);
      request.current = null;
      formElement.reset();
      setShowForm(false);
      setNotice("반품을 신청했어요. 공급처가 수거 일정을 안내합니다.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "반품 신청을 처리하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel return-panel" aria-labelledby="order-returns-heading">
      <div className="section-title">
        <h2 id="order-returns-heading">반품</h2>
        <button className="button secondary" type="button" onClick={() => void load()}
          disabled={loading || submitting || disabled}>새로고침</button>
      </div>
      {loading && <p role="status">반품 이력을 불러오는 중입니다.</p>}
      <p className="return-feedback" role="status">{notice}</p>
      {error && <p className="return-error" role="alert">{error}</p>}
      {!!returns?.length && (
        <ul className="return-list">
          {returns.map((item) => (
            <li className="return-card" key={item.id}>
              <strong>{item.quantity}개 반품</strong>
              <p className="return-reason">{item.reason}</p>
              <ReturnProgress item={item} />
            </li>
          ))}
        </ul>
      )}
      {remaining > 0 && (
        <button className="button secondary" type="button" aria-expanded={showForm} aria-controls="order-return-form"
          disabled={submitting || disabled || loading} onClick={() => setShowForm(!showForm)}>
          {showForm ? "신청 접기" : "반품 신청"}
        </button>
      )}
      {returns && remaining === 0 && <p>이 주문에서 추가로 반품 신청할 수 있는 수량이 없어요.</p>}
      <form id="order-return-form" aria-labelledby="order-returns-heading" method="post"
        className="return-form" onSubmit={submit} hidden={!showForm || remaining <= 0}>
        <label htmlFor="return-quantity">반품 수량 (최대 {remaining}개)</label>
        <input id="return-quantity" name="quantity" type="number" min={1} max={remaining} step={1} required disabled={submitting || disabled} />
        <label htmlFor="return-reason">반품 사유 (필수)</label>
        <textarea id="return-reason" name="reason" rows={3} maxLength={500} required disabled={submitting || disabled} />
        <button className="button primary" type="submit" disabled={submitting || disabled || loading}>
          {submitting ? "신청 중…" : "반품 신청 보내기"}
        </button>
      </form>
    </section>
  );
}
