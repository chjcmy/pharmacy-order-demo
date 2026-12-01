"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./product-interest-panel.module.css";

type ProductInterestReport = {
  days: number;
  items: Array<{
    itemCode: string;
    itemName: string;
    companyName: string | null;
    pharmacyCount: number;
    orderable: boolean;
  }>;
};

export default function ProductInterestPanel({ revision }: { revision: number }) {
  const router = useRouter();
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<ProductInterestReport>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      const response = await fetch(`/api/members/admin-product-interest?days=${days}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return router.replace("/account?accountType=admin");
      if (!response.ok) throw new Error();
      const data: ProductInterestReport = await response.json();
      if (controller.signal.aborted) return;
      setError("");
      setReport(data);
    }

    void load().catch(() => {
      if (!controller.signal.aborted) setError("품목 관심 현황을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [days, revision, router]);

  return (
    <section className="panel inventory-panel">
      <div className={`section-title ${styles.heading}`}>
        <h2 id="product-interest-heading">품목 관심 현황</h2>
        <div className={styles.period}>
          <label htmlFor="product-interest-period">조회 기간</label>
          <select id="product-interest-period" value={days} onChange={(event) => {
            setReport(undefined);
            setError("");
            setDays(Number(event.target.value));
          }}>
            {[7, 30, 90, 365].map((period) => <option key={period} value={period}>최근 {period}일</option>)}
          </select>
        </div>
      </div>
      {error ? <p className="account-error" role="alert">{error}</p>
        : !report ? <p>품목 관심 현황을 불러오는 중입니다.</p>
        : report.items.length === 0 ? <p role="status">선택한 기간에 기록된 품목 관심이 없습니다.</p>
        : (
          <div className={styles.tableScroll} tabIndex={0} role="region" aria-labelledby="product-interest-heading">
            <table className={styles.report}>
              <caption>최근 {report.days}일간 품목을 선택한 약국 수</caption>
              <thead>
                <tr>
                  <th scope="col">품목</th><th scope="col">품목코드</th><th scope="col">제약사</th>
                  <th scope="col">관심 약국</th><th scope="col">발주 상태</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => (
                  <tr key={item.itemCode}>
                    <th scope="row">{item.itemName}</th>
                    <td>{item.itemCode}</td>
                    <td>{item.companyName ?? "—"}</td>
                    <td>{item.pharmacyCount.toLocaleString("ko-KR")}곳</td>
                    <td>{item.orderable ? "발주 가능" : "발주 불가"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
