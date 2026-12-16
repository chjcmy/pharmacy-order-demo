import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CompanyOrderReturn, OrderReturn } from "../../types/api";
import { returnApi } from "../../components/orders/return-api";
import ReturnProgress from "../../components/orders/return-progress";
import ui from "./company.module.css";

export default function CompanyReturnsPanel({ disabled }: { disabled: boolean }) {
  const [returns, setReturns] = useState<CompanyOrderReturn[]>();
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const data = await returnApi<CompanyOrderReturn[]>("/company-returns", { signal });
      if (!signal?.aborted) setReturns(data);
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "반품 요청을 불러오지 못했습니다.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const busy = disabled || loading || !!savingId;

  async function save(returnId: string, pickup?: { carrier: string; pickupDate: string; pickupReference?: string }) {
    if (busy) return;
    setSavingId(returnId);
    setError("");
    setNotice("");
    try {
      const path = pickup ? "/company-returns" : "/company-return-pickup";
      const result = await returnApi<OrderReturn>(path, { body: { returnId, ...pickup } });
      setReturns((current) => current?.map((item) => item.id === returnId ? { ...item, ...result } : item));
      setNotice(pickup ? "수거 일정을 약국에 안내했어요." : "수거를 확인하고 약국 재고에 반영했어요.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "반품 정보를 저장하지 못했습니다.");
    } finally {
      setSavingId("");
    }
  }

  function schedule(event: FormEvent<HTMLFormElement>, returnId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const carrier = String(form.get("carrier") ?? "").trim();
    const pickupReference = String(form.get("pickupReference") ?? "").trim();
    if (!carrier) {
      setError("수거 배송사를 입력해 주세요.");
      return;
    }
    void save(returnId, {
      carrier,
      pickupDate: String(form.get("pickupDate") ?? ""),
      pickupReference: pickupReference || undefined,
    });
  }

  return (
    <section className={`panel ${ui.panel} return-panel`} aria-labelledby="company-returns-heading">
      <div className="section-title">
        <h2 id="company-returns-heading">반품 요청</h2>
        <button className="button secondary" type="button" onClick={() => void load()} disabled={busy}>새로고침</button>
      </div>
      <p>배송사에 방문 수거를 접수한 뒤 약국에 일정을 안내해 주세요.</p>
      {loading && <p role="status">반품 요청을 불러오는 중입니다.</p>}
      <p className="return-feedback" role="status">{notice}</p>
      {error && <p className="return-error" role="alert">{error}</p>}
      {returns?.length === 0 && <p>접수된 반품 요청이 없어요.</p>}
      {!!returns?.length && (
        <ul className="return-list">
          {returns.map((item) => (
            <li className="return-card" key={item.id}>
              <h3 id={`return-${item.id}-heading`}>{item.itemName} · {item.quantity}개</h3>
              <p>{item.specification} · 주문 #{item.orderId.slice(0, 8)}</p>
              <p><strong>{item.pharmacyName}</strong>{item.pharmacyAddress && ` · ${item.pharmacyAddress}`}</p>
              <p className="return-reason"><strong>반품 사유</strong> {item.reason}</p>
              <ReturnProgress item={item} />
              {!item.pickedUpAt && (
                <form className="return-form" aria-labelledby={`return-${item.id}-heading`} method="post"
                  onSubmit={(event) => schedule(event, item.id)}
                  key={JSON.stringify([item.carrier, item.pickupDate, item.pickupReference])}>
                  <label htmlFor={`return-${item.id}-carrier`}>수거 배송사</label>
                  <input id={`return-${item.id}-carrier`} name="carrier" required maxLength={100} defaultValue={item.carrier ?? ""} disabled={busy} />
                  <label htmlFor={`return-${item.id}-date`}>수거 예정일</label>
                  <input id={`return-${item.id}-date`} name="pickupDate" type="date" required defaultValue={item.pickupDate ?? ""} disabled={busy} />
                  <label htmlFor={`return-${item.id}-reference`}>배송사 예약 번호 (선택)</label>
                  <input id={`return-${item.id}-reference`} name="pickupReference" maxLength={100} defaultValue={item.pickupReference ?? ""} disabled={busy} />
                  <button className="button secondary" type="submit" disabled={busy}>{item.carrier ? "수거 일정 수정" : "수거 일정 등록"}</button>
                  {item.carrier && (
                    <button className="button primary" type="button" disabled={busy} onClick={() => void save(item.id)}>
                      수거 완료 확인
                    </button>
                  )}
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
