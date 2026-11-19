import type { FormEvent } from "react";
import { ArrowRight, LoaderCircle, Plus } from "lucide-react";
import type { DrugProduct, Inventory } from "../../types/api";
import DrugProductPicker from "../drug-product-picker";

type OrderFormProps = {
  drugProduct: DrugProduct | null;
  orderOffers: Inventory[];
  item: Inventory | undefined;
  itemDrug: Inventory["drugProduct"];
  quantity: string;
  parent: string | undefined;
  loading: boolean;
  busy: boolean;
  submitting: boolean;
  onDrugProductChange: (product: DrugProduct | null) => void;
  onItemChange: (id: string) => void;
  onQuantityChange: (quantity: string) => void;
  onCancelRetry: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export default function OrderForm({
  drugProduct,
  orderOffers,
  item,
  itemDrug,
  quantity,
  parent,
  loading,
  busy,
  submitting,
  onDrugProductChange,
  onItemChange,
  onQuantityChange,
  onCancelRetry,
  onSubmit,
}: OrderFormProps) {
  return (
    <section className="panel order-form" id="order-form">
      <div className="section-title">
        <h2>
          <Plus size={19} /> {parent ? "재발주 준비" : "새 발주"}
        </h2>
        <span className="muted">직접 요청</span>
      </div>
      {!parent && (
        <DrugProductPicker
          selected={drugProduct}
          disabled={busy || loading}
          onSelect={onDrugProductChange}
        />
      )}
      <form onSubmit={onSubmit}>
        <label htmlFor="item">{drugProduct && !parent ? "공급처 판매 항목" : "발주 품목"}</label>
        <select
          id="item"
          value={item?.id ?? ""}
          disabled={busy || loading || !!parent || !orderOffers.length}
          onChange={(e) => onItemChange(e.target.value)}
        >
          {!item && <option value="">{loading ? "품목을 불러오는 중" : "등록된 판매 품목 없음"}</option>}
          {orderOffers.map((i) => (
            <option key={i.id} value={i.id}>
              {drugProduct && !parent
                ? `${i.supplier} · ${i.specification}`
                : `${i.name} · ${i.supplier} · ${i.specification}`}
            </option>
          ))}
        </select>
        <div className="item-meta">
          <span>{item?.specification || (!loading && "공급처의 판매 품목이 등록되면 발주할 수 있어요.")}</span>
          <span>
            {item?.supplier || "—"}{" "}
            <span className="tiny-label">공급처</span>
          </span>
        </div>
        {itemDrug ? (
          <dl className="item-drug-details">
            <div><dt>주성분</dt><dd>{itemDrug.mainIngredient || "미제공"}</dd></div>
            <div><dt>허가 업체</dt><dd>{itemDrug.companyName || "미제공"}</dd></div>
          </dl>
        ) : item && <p className="field-help">연결된 식약처 허가정보가 없습니다.</p>}
        <div className="stock-line">
          <span>현재 발주 가능 재고</span>
          <strong>
            {item?.stock ?? "—"}
            <small> 개</small>
          </strong>
        </div>
        <label htmlFor="quantity">발주 수량</label>
        <div className="quantity-input">
          <input
            id="quantity"
            type="number"
            min="1"
            max="10000"
            step="1"
            value={quantity}
            disabled={busy || loading || !item}
            onChange={(e) => onQuantityChange(e.target.value)}
            required
          />
          <span>개</span>
        </div>
        <p className="field-help">
          요청 시점의 재고를 서버가 다시 확인합니다.
        </p>
        {parent && (
          <p className="retry-note">
            원주문 #{parent.slice(0, 8)}의 재발주입니다.{" "}
            <button
              type="button"
              className="text-button"
              onClick={onCancelRetry}
            >
              초안 취소
            </button>
          </p>
        )}
        <button
          className="button primary full"
          disabled={busy || loading || !item || !quantity}
          type="submit"
        >
          {submitting ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Plus size={17} />
          )}{" "}
          발주 요청
          <ArrowRight size={16} />
        </button>
      </form>
    </section>
  );
}
