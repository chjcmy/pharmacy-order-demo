"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  History,
  Layers3,
  LoaderCircle,
  LogIn,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { Analysis, DrugProduct, Inventory, Member, Order, OrderDetail, PharmacyInventory, PharmacyStock } from "../types/api";
import { formatTime } from "./format-time";
import OrderDetailPanel from "./orders/order-detail-panel";
import PharmacyInventoryPanel from "./orders/pharmacy-inventory-panel";
import OrderForm from "./orders/order-form";
import OrderStatusBadge from "./orders/order-status-badge";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(
      typeof body?.message === "string"
        ? body.message
        : "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
  return res.json();
}

function keepLatestOrder<T extends Order>(current: T | null, incoming: T): T {
  if ((current?.receivedAt && !incoming.receivedAt) || (current?.shippedAt && !incoming.shippedAt)) return current;
  return incoming;
}

export default function Workspace({ orderId }: { orderId?: string }) {
  const router = useRouter();
  const [member, setMember] = useState<Extract<Member, { accountType: "pharmacy" }> | null>(null);
  const [memberLoading, setMemberLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [memberError, setMemberError] = useState("");
  const [inventory, setInventory] = useState<Inventory[]>([]);
  const [pharmacyInventory, setPharmacyInventory] = useState<{
    memberId: string;
    orderId?: string;
    data: PharmacyInventory;
  }>();
  const [pharmacyInventoryError, setPharmacyInventoryError] = useState("");
  const [inventoryRevision, setInventoryRevision] = useState(0);
  const [orders, setOrders] = useState<Order[]>([]);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [mode, setMode] = useState<"demo" | "ai">("demo");
  const [itemId, setItemId] = useState("");
  const [drugProduct, setDrugProduct] = useState<DrugProduct | null>(null);
  const [quantity, setQuantity] = useState("3");
  const [parent, setParent] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/members/me", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return;
        if (!response.ok) throw new Error("회원 정보를 확인하지 못했습니다.");
        const account: Member = await response.json();
        if (controller.signal.aborted) return;
        if (account.accountType === "company") router.replace("/company");
        else if (account.accountType === "admin") router.replace("/admin");
        else setMember(account);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMemberError("회원 정보를 확인하지 못했습니다.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setMemberLoading(false);
      });
    return () => controller.abort();
  }, [router]);

  async function logout() {
    setLoggingOut(true);
    setMemberError("");
    try {
      const response = await fetch("/api/members/logout", { method: "POST" });
      if (!response.ok) throw new Error("로그아웃 실패");
      setMember(null);
    } catch {
      setMemberError("로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoggingOut(false);
    }
  }

  const memberId = member?.id;
  const ownInventory = pharmacyInventory?.memberId === memberId && pharmacyInventory?.orderId === orderId
    ? pharmacyInventory?.data : undefined;

  useEffect(() => {
    if (!memberId) return;
    const controller = new AbortController();
    const query = orderId ? `?${new URLSearchParams({ orderId })}` : "";
    setPharmacyInventoryError("");
    api<PharmacyInventory>(`/members/pharmacy-inventory${query}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setPharmacyInventory({ memberId, orderId, data });
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setPharmacyInventoryError(failure.message);
      });
    return () => controller.abort();
  }, [memberId, orderId, inventoryRevision]);

  async function updatePharmacyStock(item: PharmacyStock, stock: number) {
    try {
      await api("/members/pharmacy-stock", {
        method: "POST",
        body: JSON.stringify({ productId: item.productId, expectedStock: item.stock, stock }),
      });
      setPharmacyInventory((current) => {
        if (!current || current.memberId !== memberId) return current;
        return {
          ...current,
          data: { ...current.data, items: current.data.items.map((entry) =>
            entry.productId === item.productId ? { ...entry, stock } : entry) },
        };
      });
    } finally {
      setInventoryRevision((revision) => revision + 1);
    }
  }

  const generation = useRef(0);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const orderOffers = drugProduct && !parent
    ? inventory.filter((offer) => drugProduct.offerIds.includes(offer.id))
    : inventory;
  const item = orderOffers.find((i) => i.id === itemId) ?? (parent ? undefined : orderOffers[0]);
  const itemDrug = item?.drugProduct ?? (parent ? null : drugProduct);
  const live = inventory.find((i) => i.id === order?.itemId);
  const refresh = useCallback(async () => {
    const [items, history, health] = await Promise.all([
      api<Inventory[]>("/inventory"),
      api<Order[]>("/orders"),
      api<{ analysisMode: "demo" | "ai" }>("/health"),
    ]);
    setInventory(items);
    setOrders(history);
    setMode(health.analysisMode);
  }, []);

  const refreshOrderStatus = useCallback(async (signal?: AbortSignal) => {
    if (!orderId) return;
    const token = generation.current;
    try {
      const detail = await api<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`, { signal });
      if (signal?.aborted || generation.current !== token) return;
      setOrder((current) => keepLatestOrder(current, detail));
      setOrders((current) => current.map((entry) => entry.id === detail.id ? keepLatestOrder(entry, detail) : entry));
    } catch (failure) {
      if (!signal && generation.current === token) {
        setError(failure instanceof Error ? failure.message : "주문 상태를 확인하지 못했습니다.");
      }
    }
  }, [orderId]);

  const waitingForShipment = order?.id === orderId && order?.status === "ACCEPTED" && !order.shippedAt;
  useEffect(() => {
    if (!waitingForShipment) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function checkShipment() {
      await refreshOrderStatus(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(checkShipment, 5000);
    }
    timer = setTimeout(checkShipment, 5000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refreshOrderStatus, waitingForShipment]);
  useEffect(() => {
    const token = ++generation.current;
    setLoading(true);
    setError("");
    setAnalysis(null);
    setOrder(null);
    setBusy("");
    Promise.all([
      refresh(),
      orderId
        ? api<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`)
        : Promise.resolve(null),
    ])
      .then(([, detail]) => {
        if (generation.current === token) setOrder(detail);
      })
      .catch((e) => {
        if (generation.current === token) setError(e.message);
      })
      .finally(() => {
        if (generation.current === token) setLoading(false);
      });
    return () => {
      generation.current++;
    };
  }, [orderId, refresh]);

  function selectDrugProduct(product: DrugProduct | null) {
    setDrugProduct(product);
    const offer = product
      ? inventory.find(({ id }) => product.offerIds.includes(id))
      : inventory[0];
    setItemId(offer?.id ?? "");
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || memberLoading || !item) return;
    setBusy("order");
    setError("");
    setNotice("");
    const body = {
      itemId: item.id,
      quantity: Number(quantity),
      ...(parent ? { parentOrderId: parent } : {}),
    };
    const fingerprint = JSON.stringify([memberId, body]);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const created = await api<OrderDetail>(memberId ? "/members/pharmacy-orders" : "/orders", {
        method: "POST",
        headers: { "idempotency-key": request.current.key },
        body: JSON.stringify(body),
      });
      request.current = null;
      setParent(undefined);
      setAnalysis(null);
      router.push(`/orders/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "발주 요청에 실패했습니다.");
    } finally {
      setBusy("");
    }
  }
  async function receiveOrder() {
    if (!order || busy || !ownInventory?.ownsOrder) return;
    const token = generation.current;
    setBusy("receive");
    setError("");
    setNotice("");
    try {
      const received = await api<OrderDetail>("/members/pharmacy-receive-order", {
        method: "POST",
        body: JSON.stringify({ orderId: order.id }),
      });
      setInventoryRevision((revision) => revision + 1);
      if (generation.current !== token) return;
      setOrder(received);
      setOrders((current) => current.map((entry) => entry.id === received.id ? received : entry));
      setNotice("도착 완료로 변경하고 약국 재고에 반영했습니다.");
    } catch (failure) {
      if (generation.current === token) {
        setError(failure instanceof Error ? failure.message : "도착 처리를 하지 못했습니다.");
      }
    } finally {
      if (generation.current === token) setBusy("");
    }
  }

  async function analyze() {
    if (!order || busy) return;
    const token = generation.current;
    setBusy("analysis");
    setError("");
    try {
      const result = await api<Analysis>(`/orders/${order.id}/analysis`, {
        method: "POST",
      });
      if (token === generation.current) {
        setAnalysis(result);
        await refresh();
      }
    } catch (e) {
      if (token === generation.current)
        setError(e instanceof Error ? e.message : "분석에 실패했습니다.");
    } finally {
      if (token === generation.current) setBusy("");
    }
  }
  function prepareRetry() {
    if (!order) return;
    setDrugProduct(null);
    setItemId(order.itemId);
    setQuantity(String(order.quantity));
    setParent(order.id);
    setNotice(
      "재발주 초안을 준비했습니다. 수량을 확인한 뒤 발주 요청을 눌러 주세요.",
    );
    document.getElementById("quantity")?.focus();
  }
  const stale =
    analysis &&
    live &&
    analysis.evidence.inventory.updatedAt !== live.updatedAt;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Plus size={23} strokeWidth={3} />
          </span>
          <span>
            온유<span className="brand-sub">PHARMACY WORKSPACE</span>
          </span>
        </Link>
        <div className="workspace-name">
          <span className="avatar">{member?.pharmacyName.slice(0, 1) ?? "온"}</span>
          <div>
            {member?.pharmacyName ?? "온유약국"} <small>가상 운영 워크스페이스</small>
          </div>
          <ChevronRight size={15} />
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="주 메뉴">
          <Link href="/" className="nav-link selected">
            <ClipboardList size={18} />
            발주 관리
            <span className="nav-dot" />
          </Link>
          <a className="nav-link" href="#history">
            <History size={18} />
            주문 이력
          </a>
          {member && (
            <a className="nav-link" href="#pharmacy-inventory">
              <Layers3 size={18} />
              약국 재고
            </a>
          )}
          <a className="nav-link" href="#inventory">
            <Package size={18} />
            공급처 재고
          </a>
        </nav>
        <div className="sidebar-note">
          <ShieldCheck size={21} />
          <strong>판단의 근거를 남깁니다.</strong>
          <p>
            서버가 재고를 판정하고,
            <br />
            AI가 기록을 설명합니다.
            <br />
            최종 결정은 운영자의 몫입니다.
          </p>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div>
            워크스페이스 <ChevronRight size={14} />
            <strong>발주 관리</strong>
          </div>
          <div className="account-tools">
            {memberLoading ? (
              <span role="status">회원 확인 중</span>
            ) : member ? (
              <>
                <span className="account-name" title={member.pharmacyName}>{member.pharmacyName}</span>
                <button type="button" className="account-control" onClick={logout} disabled={loggingOut}>
                  <LogOut size={15} aria-hidden="true" />{loggingOut ? "처리 중…" : "로그아웃"}
                </button>
              </>
            ) : (
              <Link href="/account" className="account-control"><LogIn size={15} aria-hidden="true" /> 로그인</Link>
            )}
          </div>
        </header>
        <main>
          {memberError && <p className="account-error" role="alert">{memberError}</p>}
          <div className="page-heading">
            <div>
              <p className="eyebrow">ORDER OPERATIONS</p>
              <h1>발주 관리</h1>
              <p className="subtitle">
                발주부터 원인 확인까지, 모든 판단을 기록과 함께.
              </p>
            </div>
            <span className="today">
              <Clock3 size={15} /> 모든 시각 KST
            </span>
          </div>
          {error && (
            <div className="message error" role="alert">
              <XCircle size={18} />
              <span>{error}</span>
              <button
                onClick={() => {
                  setError("");
                  void refresh().catch((e) => setError(e.message));
                }}
              >
                연결 다시 확인
              </button>
            </div>
          )}
          {notice && (
            <div className="message info" role="status">
              <CheckCircle2 size={18} />
              <span>{notice}</span>
              <button aria-label="알림 닫기" onClick={() => setNotice("")}>
                닫기
              </button>
            </div>
          )}
          <div className="work-grid">
            <div className="left-column">
              <OrderForm
                drugProduct={drugProduct}
                orderOffers={orderOffers}
                item={item}
                itemDrug={itemDrug}
                quantity={quantity}
                parent={parent}
                loading={loading}
                busy={!!busy || memberLoading || loggingOut}
                submitting={busy === "order"}
                onDrugProductChange={selectDrugProduct}
                onItemChange={setItemId}
                onQuantityChange={setQuantity}
                onCancelRetry={() => setParent(undefined)}
                onSubmit={submit}
              />
              <section className="panel history-panel" id="history">
                <div className="section-title">
                  <h2>주문 이력</h2>
                  <span className="count">{orders.length}</span>
                </div>
                <p className="small muted history-help">최근 100건 · 최신순</p>
                <div className="history-list">
                  {orders.length === 0 ? (
                    <div className="empty-history">
                      <History size={25} />
                      <p>아직 발주한 주문이 없습니다.</p>
                    </div>
                  ) : (
                    orders.map((o) => (
                      <Link
                        href={`/orders/${o.id}`}
                        key={o.id}
                        className={`history-item ${o.id === orderId ? "active" : ""}`}
                      >
                        <div>
                          <strong>{o.itemName}</strong>
                          <span>
                            {formatTime(o.processedAt, true)} · {o.quantity}개
                          </span>
                        </div>
                        <OrderStatusBadge status={o.status} shippedAt={o.shippedAt} receivedAt={o.receivedAt} />
                      </Link>
                    ))
                  )}
                </div>
              </section>
            </div>
            <div className="detail-column">
              <OrderDetailPanel
                order={order}
                orderId={orderId}
                loading={loading}
                onReceive={ownInventory?.ownsOrder ? receiveOrder : undefined}
                showReceiveHelp={!memberLoading && (!member || ownInventory?.ownsOrder === false)}
                orderWithoutOwner={ownInventory?.orderWithoutOwner ?? false}
                receiving={busy === "receive"}
                receiveDisabled={!!busy || loggingOut}
                onRefreshOrderStatus={() => void refreshOrderStatus()}
              />
              {!loading && order && (
                <section
                  className="panel analysis-panel"
                  aria-busy={busy === "analysis"}
                >
                  <div className="section-title">
                    <h2>
                      <Sparkles size={19} /> 원인 확인
                    </h2>
                    <span
                      className={`mode-badge ${mode === "ai" ? "live-mode" : ""}`}
                    >
                      {mode === "demo" ? "규칙 기반 데모" : "AI 연결"}
                    </span>
                  </div>
                  <p className="analysis-intro">
                    주문 이력과 현재 재고를 함께 조회해, 당시와 지금을
                    구분합니다.
                  </p>
                  {!analysis && (
                    <div className="analysis-empty">
                      <div className="tool-chips">
                        <span>
                          <History size={14} />
                          주문 이력 조회
                        </span>
                        <Plus size={12} />
                        <span>
                          <Package size={14} />
                          현재 재고 조회
                        </span>
                      </div>
                      <p>
                        {mode === "demo"
                          ? "현재는 API 키 없이 규칙 기반 설명을 제공합니다."
                          : "AI는 조회 도구만 사용합니다. 주문을 변경하지 않습니다."}
                      </p>
                    </div>
                  )}
                  {analysis && (
                    <div className="analysis-result" aria-live="polite">
                      <div className="analysis-stamp">
                        <CheckCircle2 size={15} />
                        {analysis.mode === "ai"
                          ? "AI 분석 완료"
                          : "규칙 기반 설명 완료"}
                        <span>{formatTime(analysis.analyzedAt)} 기준</span>
                      </div>
                      <p className="summary">{analysis.summary}</p>
                      <div className="comparison">
                        <div>
                          <span>발주 당시 · 기록 보존</span>
                          <strong>
                            {analysis.evidence.order.stockAtDecision}
                            <small>개</small>
                          </strong>
                          <time>
                            {formatTime(analysis.evidence.order.processedAt)}
                          </time>
                        </div>
                        <ArrowRight size={20} />
                        <div>
                          <span>분석 시 조회 재고</span>
                          <strong>
                            {analysis.evidence.inventory.stock}
                            <small>개</small>
                          </strong>
                          <time>
                            {formatTime(analysis.evidence.inventoryReadAt)}
                          </time>
                        </div>
                      </div>
                      {stale && (
                        <p className="stale-notice" role="status">
                          분석 이후 재고가 변경되었습니다. 다시 조회해 최신
                          재고를 확인하세요.
                        </p>
                      )}
                      <div className="next-action">
                        <span>다음 조치 제안</span>
                        <p>{analysis.nextAction}</p>
                      </div>
                      <details className="evidence">
                        <summary>
                          조회 근거와 도구 실행 기록{" "}
                          <span>{analysis.toolTrace.length}건</span>
                        </summary>
                        {analysis.toolTrace.map((t, i) => (
                          <div key={i}>
                            <code>{t.name}</code>
                            <time>{formatTime(t.at)}</time>
                          </div>
                        ))}
                        <p>
                          근거 주문 #{analysis.evidence.order.id.slice(0, 8)}{" "}
                          · {analysis.evidence.inventory.supplier}
                          <br />
                          재고 최종 변경:{" "}
                          {formatTime(analysis.evidence.inventory.updatedAt, true)}
                        </p>
                      </details>
                    </div>
                  )}
                  <div className="analysis-actions">
                    <button
                      className="button ai-button"
                      onClick={analyze}
                      disabled={!!busy}
                    >
                      {busy === "analysis" ? (
                        <LoaderCircle size={17} className="spin" />
                      ) : analysis ? (
                        <RefreshCw size={16} />
                      ) : (
                        <Sparkles size={17} />
                      )}{" "}
                      {busy === "analysis"
                        ? "근거를 조회하고 있습니다…"
                        : analysis
                          ? "다시 조회하기"
                          : "AI로 원인 확인"}
                    </button>
                    {order.status === "FAILED" && (
                      <button
                        className="button secondary"
                        onClick={prepareRetry}
                        disabled={!!busy}
                      >
                        재발주 준비 <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                  <p className="boundary">
                    <ShieldCheck size={13} /> 제안은 자동 실행되지 않습니다.
                    재발주는 운영자가 결정합니다.
                  </p>
                </section>
              )}
            </div>
          </div>
          {member && (
            <PharmacyInventoryPanel
              key={member.id}
              items={ownInventory?.items}
              error={pharmacyInventoryError}
              onRefresh={() => setInventoryRevision((revision) => revision + 1)}
              onUpdate={updatePharmacyStock}
            />
          )}
          <section className="panel inventory-panel" id="inventory">
            <div className="section-title">
              <h2>
                <Layers3 size={18} /> 공급처 재고
              </h2>
              <button
                className="text-button"
                disabled={!!busy}
                onClick={() => {
                  void refresh().catch((e) => setError(e.message));
                }}
              >
                <RefreshCw size={13} />
                새로고침
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>품목명</th>
                    <th>규격</th>
                    <th>공급처</th>
                    <th>발주 가능 재고</th>
                    <th>최종 변경 시각</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && !inventory.length && (
                    <tr><td colSpan={5}>등록된 공급처 재고가 없습니다.</td></tr>
                  )}
                  {inventory.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <Package size={16} />
                        <strong>{i.name}</strong>
                      </td>
                      <td>{i.specification}</td>
                      <td>{i.supplier}</td>
                      <td>
                        <span className={i.stock < 3 ? "low-stock" : ""}>
                          {i.stock}개
                        </span>
                        {i.stock < 3 && (
                          <span className="stock-tag">재고 부족</span>
                        )}
                      </td>
                      <td>{formatTime(i.updatedAt, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <footer>
            <span>
              <Activity size={13} /> 서버 판정 → 기록 보존 → 근거 조회 → 운영자
              결정
            </span>
            <span>가상 발주 데모 · 실제 주문은 전송되지 않습니다.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
