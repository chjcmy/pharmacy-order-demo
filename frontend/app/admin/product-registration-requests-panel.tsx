"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatTime } from "../../components/format-time";
import styles from "./product-interest-panel.module.css";

type RegistrationRequestSummary = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  pharmacyCount: number;
  lastRequestedAt: string;
};

export default function ProductRegistrationRequestsPanel({ revision }: { revision: number }) {
  const router = useRouter();
  const [items, setItems] = useState<RegistrationRequestSummary[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setError(false);
      const response = await fetch("/api/members/admin-product-registration-requests", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return router.replace("/account?accountType=admin");
      if (!response.ok) throw new Error();
      const data: { items: RegistrationRequestSummary[] } = await response.json();
      if (!controller.signal.aborted) setItems(data.items);
    }

    void load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [revision, router]);

  return (
    <section className="panel inventory-panel" aria-labelledby="supplier-requests-heading">
      <div className="section-title"><h2 id="supplier-requests-heading">제약사 요청</h2></div>
      {error ? <p className="account-error" role="alert">제약사 요청을 불러오지 못했어요. 새로고침해 주세요.</p>
        : !items ? <p role="status">제약사 요청을 불러오는 중이에요.</p>
        : !items.length ? <p>접수된 품목 등록 요청이 없어요.</p>
        : (
          <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="품목 등록 요청 표">
            <table className={styles.report}>
              <thead>
                <tr>
                  <th scope="col">품목</th><th scope="col">품목코드</th><th scope="col">허가 업체</th>
                  <th scope="col">요청 약국 수</th><th scope="col">최근 요청 (KST)</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.itemCode}>
                    <th scope="row">{item.itemName}</th>
                    <td>{item.itemCode}</td>
                    <td>{item.companyName ?? "—"}</td>
                    <td>{item.pharmacyCount.toLocaleString("ko-KR")}곳</td>
                    <td><time dateTime={item.lastRequestedAt}>{formatTime(item.lastRequestedAt, true)}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
