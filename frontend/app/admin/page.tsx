"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Order } from "../../types/api";
import OrderStatusBadge from "../../components/orders/order-status-badge";
import ProductInterestPanel from "./product-interest-panel";
import ProductRegistrationRequestsPanel from "./product-registration-requests-panel";

type Overview = { pharmacies: number; companyAccounts: number; companies: number; orders: Order[] };

export default function AdminPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/members/admin-overview", { signal: controller.signal, cache: "no-store" });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return router.replace("/account?accountType=admin");
      if (!response.ok) throw new Error();
      const data: Overview = await response.json();
      if (!controller.signal.aborted) setOverview(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError("운영 현황을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [revision, router]);

  async function logout() {
    setLoggingOut(true);
    try {
      const response = await fetch("/api/members/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      router.replace("/account?accountType=admin");
    } catch {
      setError("로그아웃하지 못했습니다.");
      setLoggingOut(false);
    }
  }

  return (
    <div className="main-shell">
      <header className="topbar">
        <strong>앱 관리자</strong>
        {overview && <button className="account-control" type="button" onClick={logout} disabled={loggingOut}>로그아웃</button>}
      </header>
      <main>
        <div className="section-title">
          <h1>운영 현황</h1>
          <button className="text-button" type="button" onClick={() => { setError(""); setRevision(revision + 1); }}>새로고침</button>
        </div>
        {error && <p className="account-error" role="alert">{error}</p>}
        {!overview && !error && <p role="status">운영 현황을 불러오는 중입니다.</p>}
        {overview && (
          <>
            <ProductRegistrationRequestsPanel revision={revision} />
            <ProductInterestPanel revision={revision} />
            <section className="panel inventory-panel" aria-labelledby="accounts-heading">
              <div className="section-title"><h2 id="accounts-heading">계정과 제약사</h2></div>
              <dl className="item-drug-details">
                <div><dt>약국 계정</dt><dd>{overview.pharmacies}개</dd></div>
                <div><dt>제약사 계정</dt><dd>{overview.companyAccounts}개</dd></div>
                <div><dt>등록 제약사</dt><dd>{overview.companies}곳</dd></div>
              </dl>
            </section>
            <section className="panel inventory-panel" aria-labelledby="recent-orders-heading">
              <div className="section-title"><h2 id="recent-orders-heading">최근 발주</h2></div>
              {overview.orders.length === 0 ? <p>등록된 발주가 없습니다.</p> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>주문 번호</th><th>품목</th><th>공급처</th><th>수량</th><th>상태</th></tr></thead>
                    <tbody>{overview.orders.map((order) => (
                      <tr key={order.id}>
                        <td>#{order.id.slice(0, 8)}</td><td>{order.itemName}</td><td>{order.supplier}</td><td>{order.quantity}</td>
                        <td><OrderStatusBadge {...order} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
