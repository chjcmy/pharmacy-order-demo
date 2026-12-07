import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, Layers3, PackageOpen, RefreshCw } from "lucide-react";
import type { PharmacyStock } from "../../types/api";

type Props = {
  items?: PharmacyStock[];
  error: string;
  onRefresh: () => void;
  onUpdate: (item: PharmacyStock, stock: number) => Promise<void>;
};

export default function PharmacyInventoryPanel({ items, error, onRefresh, onUpdate }: Props) {
  const [editing, setEditing] = useState<{ item: PharmacyStock; quantity: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving || !editing.quantity.trim()) return;
    setFeedback(undefined);
    setSaving(true);
    try {
      await onUpdate(editing.item, Number(editing.quantity));
      setEditing(null);
      setFeedback({ error: false, text: "약국 재고를 수정했습니다." });
    } catch (failure) {
      setEditing(null);
      setFeedback({ error: true, text: failure instanceof Error ? failure.message : "재고를 수정하지 못했습니다." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel inventory-panel" id="pharmacy-inventory" aria-labelledby="pharmacy-inventory-heading">
      <div className="section-title">
        <h2 id="pharmacy-inventory-heading"><Layers3 size={18} aria-hidden="true" /> 보유 품목</h2>
        <button type="button" className="text-button" onClick={onRefresh} disabled={saving}>
          <RefreshCw size={13} aria-hidden="true" /> 새로고침
        </button>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {!items && !error && <p role="status">약국 재고를 불러오고 있습니다.</p>}
      {items?.length === 0 && !error && (
        <div className="pharmacy-inventory-empty">
          <span className="pharmacy-inventory-empty-icon" aria-hidden="true"><PackageOpen size={24} /></span>
          <h3>아직 입고된 품목이 없어요</h3>
          <p>주문 상세에서 도착을 확인하면 받은 품목이 여기에 표시돼요.</p>
          <Link className="button secondary pharmacy-inventory-empty-link" href="/#history">
            발주 내역 보기 <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      )}
      {!!items?.length && (
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">품목</th><th scope="col">포장 규격</th><th scope="col">현재 수량</th><th scope="col">재고 수정</th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.productId}>
                  <td>{item.name}</td><td>{item.specification}</td><td>{item.stock}개</td>
                  <td>
                    {editing?.item.productId === item.productId ? (
                      <form onSubmit={save} className="stock-adjustment-form">
                        <input aria-label={`${item.name} 실제 재고 수량`} type="number" min="0" max="2147483647" step="1"
                          required value={editing.quantity} disabled={saving}
                          onChange={(event) => setEditing({ ...editing, quantity: event.target.value })} />
                        <button className="text-button" disabled={saving} type="submit">{saving ? "저장 중…" : "저장"}</button>
                        <button className="text-button" disabled={saving} type="button" onClick={() => setEditing(null)}>취소</button>
                      </form>
                    ) : (
                      <button className="text-button" type="button" disabled={saving} aria-label={`${item.name} 재고 수정`}
                        onClick={() => { setFeedback(undefined); setEditing({ item, quantity: String(item.stock) }); }}>
                        수량 수정
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
    </section>
  );
}
