import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import type { OrderDetail } from "../../types/api";
import { formatTime } from "../format-time";
import OrderStatusBadge from "./order-status-badge";

type OrderDetailPanelProps = {
  order: OrderDetail | null;
  orderId?: string;
  loading: boolean;
  onRefreshOrderStatus: () => void;
  onReceive?: () => void;
  showReceiveHelp: boolean;
  orderWithoutOwner: boolean;
  receiving: boolean;
  receiveDisabled: boolean;
};

export default function OrderDetailPanel({
  order,
  orderId,
  loading,
  onRefreshOrderStatus,
  onReceive,
  showReceiveHelp,
  orderWithoutOwner,
  receiving,
  receiveDisabled,
}: OrderDetailPanelProps) {
  if (loading) {
    return (
      <section className="panel empty-detail" aria-busy="true">
        <LoaderCircle className="spin" />
        <h2>주문 정보를 불러오고 있습니다.</h2>
      </section>
    );
  }

  if (!order) {
    return (
      <section className="panel empty-detail">
        <span className="empty-icon">
          <ClipboardList size={33} />
        </span>
        <p className="eyebrow">EVERY ORDER HAS A STORY</p>
        <h2>
          {orderId
            ? "주문을 불러오지 못했습니다."
            : "표시할 주문이 없습니다."}
        </h2>
        <p>
          {orderId
            ? "주문 이력에서 다른 주문을 선택하거나 새 발주를 요청하세요."
            : "발주한 주문의 처리 결과와 판정 근거가 여기에 표시됩니다."}
        </p>
        <div className="empty-flow">
          <span>발주 요청</span>
          <ArrowRight size={16} />
          <span>서버 판정</span>
          <ArrowRight size={16} />
          <span>근거 확인</span>
        </div>
      </section>
    );
  }

  const awaitingReceipt = order.status === "ACCEPTED" && !!order.shippedAt && !order.receivedAt;
  const canReceive = awaitingReceipt && !!onReceive;
  const StatusIcon = order.status === "FAILED" ? XCircle : awaitingReceipt ? Truck : CheckCircle2;

  return (
    <section className="panel detail-panel" aria-labelledby="order-detail-heading">
      <div className="section-title">
        <div className="detail-title">
          <h2 id="order-detail-heading">주문 상세</h2>
          <span className="order-id">
            #{order.id.slice(0, 8)}
          </span>
        </div>
        <OrderStatusBadge status={order.status} shippedAt={order.shippedAt} receivedAt={order.receivedAt} />
        {order.status === "ACCEPTED" && !order.shippedAt && (
          <button className="text-button" type="button" onClick={onRefreshOrderStatus}>
            <RefreshCw size={13} /> 출고 상태 새로고침
          </button>
        )}
      </div>
      <div
        className={`result-banner ${order.status === "FAILED" ? "result-failed" : "result-success"}${awaitingReceipt ? " result-awaiting-receipt" : ""}`}
      >
        <StatusIcon className="order-result-icon" size={21} aria-hidden="true" />
        <div className="order-result-copy" aria-live="polite">
          <strong>
            {order.status === "FAILED"
              ? "재고가 부족해 발주하지 못했습니다."
              : order.receivedAt
                ? `약국 재고에 ${order.quantity}개 입고했습니다.`
                : awaitingReceipt ? "약국 도착 확인 대기" : "발주가 정상적으로 접수되었습니다."}
          </strong>
          <p>{order.receivedAt ? `도착 시각 · ${formatTime(order.receivedAt, true)}`
            : order.shippedAt ? `출고 시각 · ${formatTime(order.shippedAt, true)}` : order.reason}</p>
          {canReceive && (
            <p id="receipt-action-help" className="receipt-action-help">
              상품을 받은 뒤 확인해 주세요. 약국 재고에 {order.quantity}개가 반영됩니다.
            </p>
          )}
          {!canReceive && awaitingReceipt && showReceiveHelp && (
            <p className="receipt-action-help">{orderWithoutOwner
              ? "이전 주문은 발주 약국이 기록되지 않아 도착 처리 전에 약국 계정을 연결해야 합니다."
              : "도착 처리는 발주한 약국 계정에서 할 수 있습니다."}</p>
          )}
        </div>
        {canReceive && (
          <button className="button primary order-result-action" type="button" disabled={receiveDisabled}
            aria-describedby="receipt-action-help" onClick={onReceive}>
            {receiving ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
            {receiving ? "도착 처리 중…" : "도착 완료 처리"}
          </button>
        )}
        {order.receivedAt && onReceive && (
          <a href="#pharmacy-inventory" className="button order-result-action receipt-inventory-link">
            약국 재고 보기 <ArrowRight size={15} aria-hidden="true" />
          </a>
        )}
      </div>
      <div className="order-product">
        <span className="product-icon">
          <Package size={25} />
        </span>
        <div>
          <h3>{order.itemName}</h3>
          <span>{order.supplier}</span>
        </div>
        <strong>
          {order.quantity}
          <small>개 요청</small>
        </strong>
      </div>
      <dl className="facts">
        <div>
          <dt>판정 당시 재고</dt>
          <dd>
            {order.stockAtDecision}
            <small>개</small>
          </dd>
        </div>
        <div>
          <dt>발주 요청 수량</dt>
          <dd>
            {order.quantity}
            <small>개</small>
          </dd>
        </div>
        <div>
          <dt>서버 처리 시각</dt>
          <dd className="time-value">
            {formatTime(order.processedAt)}
            <small>
              {new Date(order.processedAt).toLocaleDateString(
                "ko-KR",
                { timeZone: "Asia/Seoul" },
              )}
            </small>
          </dd>
        </div>
      </dl>
      {order.parentOrderId && (
        <p className="parent-link">
          원주문{" "}
          <Link href={`/orders/${order.parentOrderId}`}>
            #{order.parentOrderId.slice(0, 8)}
          </Link>
          에서 생성한 재발주
        </p>
      )}
      <div className="timeline-heading">
        <h3>처리 이력</h3>
        <span>
          <ShieldCheck size={13} /> 서버 기록
        </span>
      </div>
      <ol className="timeline">
        {order.events.map((ev, idx) => (
          <li key={idx}>
            <span
              className={`timeline-dot ${ev.type === "FAILED" ? "red" : ""}`}
            >
              {ev.type === "FAILED" ? (
                <XCircle size={14} />
              ) : (
                <Check size={14} />
              )}
            </span>
            <div>
              <strong>
                {ev.type === "REQUESTED"
                  ? "발주 요청 수신"
                  : ev.type === "FAILED"
                    ? "재고 부족으로 실패"
                    : "발주 접수 완료"}
              </strong>
              <p>{ev.message}</p>
            </div>
            <time dateTime={ev.at}>{formatTime(ev.at)}</time>
          </li>
        ))}
        {order.shippedAt && (
          <li>
            <span className="timeline-dot"><Check size={14} /></span>
            <div><strong>출고 완료</strong><p>{order.supplier}에서 출고 처리했습니다.</p></div>
            <time dateTime={order.shippedAt}>{formatTime(order.shippedAt, true)}</time>
          </li>
        )}
        {order.receivedAt && (
          <li>
            <span className="timeline-dot"><Check size={14} /></span>
            <div><strong>도착 완료</strong><p>약국 재고에 {order.quantity}개 입고되었습니다.</p></div>
            <time dateTime={order.receivedAt}>{formatTime(order.receivedAt, true)}</time>
          </li>
        )}
      </ol>
    </section>
  );
}
