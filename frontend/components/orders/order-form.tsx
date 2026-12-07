import { useEffect, useRef, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, Plus } from "lucide-react";
import type { DrugProduct, Inventory } from "../../types/api";
import OfferPhoto from "../offer-photo";
import { formatWon } from "../format-won";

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
  priceChanged: boolean;
  onItemChange: (id: string) => void;
  onQuantityChange: (quantity: string) => void;
  onCancelRetry: () => void;
  onBackToSearch: () => void;
  onAddToCart: () => void;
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
  priceChanged,
  onItemChange,
  onQuantityChange,
  onCancelRetry,
  onBackToSearch,
  onAddToCart,
  onSubmit,
}: OrderFormProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (drugProduct && !parent) heading.current?.focus();
  }, [drugProduct, parent]);

  const unavailable = item?.salesPaused || item?.stock === 0;
  const unitPrice = item?.unitPriceKrw;
  const count = Number(quantity);
  const validQuantity = Number.isInteger(count) && count >= 1 && count <= 10_000;
  return (
    <section className="panel order-form" id="order-form">
      <div className="section-title">
        <h2 ref={heading} tabIndex={-1}>
          <Plus size={19} /> {parent ? "재발주 준비" : "발주 정보 확인"}
        </h2>
      </div>
      {drugProduct && !parent && (
        <div className="order-product-context">
          <strong>{drugProduct.itemName}</strong>
          <button type="button" className="button small-button" disabled={submitting} onClick={onBackToSearch}>검색 결과로 돌아가기</button>
        </div>
      )}
      <form onSubmit={onSubmit}>
        <label htmlFor="item">{drugProduct && !parent ? "공급처 판매 항목" : "발주 품목"}</label>
        <select
          id="item"
          value={item?.id ?? ""}
          disabled={busy || loading || !!parent || !orderOffers.length}
          onChange={(e) => onItemChange(e.target.value)}
        >
          {!item && (
            <option value="">
              {loading ? "품목을 불러오는 중" : "등록된 판매 품목 없음"}
            </option>
          )}
          {orderOffers.map((i) => (
            <option key={i.id} value={i.id}>
              {drugProduct && !parent
                ? `${i.supplier} · ${i.specification}`
                : `${i.name} · ${i.supplier} · ${i.specification}`}
              {i.salesPaused ? " · 일시 품절" : i.stock === 0 ? " · 품절" : ""}
            </option>
          ))}
        </select>
        {item && <OfferPhoto offer={item} size={88} />}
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
            {item?.salesPaused ? 0 : item?.stock ?? "—"}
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
            disabled={busy || loading || !item || unavailable}
            onChange={(e) => onQuantityChange(e.target.value)}
            required
          />
          <span>포장</span>
        </div>
        <p className="field-help">
          {item?.salesPaused ? "공급처가 일시 품절로 표시했어요." : item?.stock === 0
            ? "현재 발주할 수 있는 재고가 없어요." : "요청 시점의 재고를 서버가 다시 확인합니다."}
        </p>
        {item && (unitPrice == null ? (
          <p className="field-help">포장당 판매가가 등록되지 않았어요.</p>
        ) : (
          <dl className="item-drug-details">
            <div><dt>포장당 단가</dt><dd>{formatWon(unitPrice)}</dd></div>
            <div><dt>발주 금액</dt><dd><strong>{validQuantity ? formatWon(unitPrice * count) : "—"}</strong></dd></div>
          </dl>
        ))}
        {priceChanged && <p className="message info" role="alert">판매가가 변경됐어요. 새 금액을 확인한 뒤 발주해 주세요.</p>}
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
        {!parent && (
          <button
            className="button primary full mb-2"
            disabled={busy || loading || !item || unavailable || unitPrice == null || !validQuantity || count > item.stock}
            type="button"
            onClick={onAddToCart}
          >
            <Plus size={17} aria-hidden="true" /> 장바구니에 담기 <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
        <button
          className={parent ? "button primary full" : "button full"}
          disabled={busy || loading || !item || unavailable || !validQuantity}
          type="submit"
        >
          {submitting ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Plus size={17} />
          )}{" "}
          {priceChanged ? "변경 단가 확인 후 결제" : parent ? "발주 결제하기" : "이 품목만 결제"}
          <ArrowRight size={16} />
        </button>
      </form>
    </section>
  );
}
