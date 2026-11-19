import { Inbox, RefreshCw, Truck } from "lucide-react";
import { useState } from "react";
import type { Order } from "../../types/api";
import ui from "./company.module.css";

export type CompanyOrder = Order & { specification: string };

const statuses = [
  { id: "all", label: "전체", empty: "접수된 발주가 없어요." },
  { id: "pending", label: "출고 대기", empty: "출고를 기다리는 발주가 없어요." },
  { id: "shipped", label: "출고 완료", empty: "출고 후 약국의 도착 확인을 기다리는 발주가 없어요." },
  { id: "received", label: "도착 완료", empty: "약국에서 도착을 확인한 발주가 없어요." },
] as const;

type Filter = (typeof statuses)[number];

const orderTime = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul",
});

function statusOf(order: CompanyOrder) {
  return order.receivedAt ? "received" : order.shippedAt ? "shipped" : "pending";
}

type Props = {
  orders: CompanyOrder[];
  loading: boolean;
  shippingId: string;
  loggingOut: boolean;
  error: string;
  notice: string;
  onRefresh: () => void;
  onShip: (orderId: string) => void;
};

export default function CompanyOrdersPanel({ orders, loading, shippingId, loggingOut, error, notice, onRefresh, onShip }: Props) {
  const [filter, setFilter] = useState<Filter>(statuses[0]);
  const grouped = { pending: [] as CompanyOrder[], shipped: [] as CompanyOrder[], received: [] as CompanyOrder[] };
  for (const order of orders) grouped[statusOf(order)].push(order);
  const visible = filter.id === "all" ? orders : grouped[filter.id];
  const busy = loading || !!shippingId || loggingOut;

  return (
    <section className={`panel ${ui.panel}`} aria-labelledby="company-orders-heading">
      <div className="section-title">
        <h2 id="company-orders-heading">받은 발주</h2>
        <button type="button" className={`button secondary ${ui.refresh}`} onClick={onRefresh} disabled={busy}>
          <RefreshCw size={15} aria-hidden="true" />
          {loading ? "불러오는 중…" : "새로고침"}
        </button>
      </div>
      <div className={ui.filters} role="group" aria-label="발주 상태">
        {statuses.map((category) => (
          <button key={category.id} type="button" aria-pressed={filter.id === category.id}
            onClick={() => setFilter(category)}>
            {category.label} <span>{category.id === "all" ? orders.length : grouped[category.id].length}</span>
          </button>
        ))}
      </div>
      {error && <p className={ui.orderError} role="alert">{error}</p>}
      {notice && <p className={ui.orderNotice} role="status">{notice}</p>}
      {visible.length === 0 && !loading && !error && (
        <div className={ui.empty}>
          <Inbox size={23} aria-hidden="true" />
          <p>{filter.empty}</p>
        </div>
      )}
      {!!visible.length && (
        <ul className={ui.orders} aria-label={filter.id === "all" ? "전체 발주 목록" : `${filter.label} 발주 목록`} aria-busy={loading}>
          {visible.map((order) => {
            const status = statusOf(order);
            const lastEvent = order.receivedAt ?? order.shippedAt ?? order.processedAt;
            return (
              <li key={order.id} className={ui.order}>
                <div className={ui.orderDetails}>
                  <span className={ui.orderKey}>주문 #{order.id.slice(0, 8)}</span>
                  <h3>{order.itemName}</h3>
                  <p>{order.specification}</p>
                </div>
                <div className={ui.orderState}>
                  <span className={`${ui.badge} ${status === "pending" ? ui.pending : status === "received" ? ui.received : ""}`}>
                    {status === "pending" ? "출고 대기" : status === "shipped" ? "출고 완료" : "도착 완료"}
                  </span>
                  <time dateTime={lastEvent}>
                    {status === "pending" ? "접수" : status === "shipped" ? "출고" : "도착"} · {orderTime.format(new Date(lastEvent))}
                  </time>
                </div>
                <div className={ui.orderQuantity}><span>발주 수량</span><strong>{order.quantity}개</strong></div>
                {status === "pending" && (
                  <button type="button" className={`button primary ${ui.ship}`} disabled={busy}
                    aria-label={`주문 ${order.id.slice(0, 8)} 출고 처리`} onClick={() => onShip(order.id)}>
                    <Truck size={16} aria-hidden="true" />
                    {shippingId === order.id ? "처리 중…" : "출고 처리"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
