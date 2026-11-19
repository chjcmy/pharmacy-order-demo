"use client";

import { useEffect, useState } from "react";
import type { DrugProduct } from "../types/api";

export default function DrugProductPicker({
  selected, onSelect, disabled,
}: {
  selected: DrugProduct | null;
  onSelect: (product: DrugProduct | null) => void;
  disabled: boolean;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState({ text: "", forceMfds: false });
  const [result, setResult] = useState<{
    items: DrugProduct[];
    hasMore: boolean;
    source: "saved" | "MFDS";
  } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query.text });
    if (query.forceMfds) params.set("source", "mfds");
    fetch(`/api/catalog/drug-products?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(query.forceMfds
          ? "식약처 검색에 실패했습니다. 다시 시도해 주세요."
          : "허가 품목을 불러오지 못했습니다. 다시 검색해 주세요.");
      });
    return () => controller.abort();
  }, [query]);

  function search(forceMfds: boolean) {
    setResult(null);
    setError("");
    setQuery({ text: input.trim(), forceMfds });
  }

  const searchingMfds = query.forceMfds && !result && !error;
  const details = selected && [
    ["품목코드", selected.itemCode], ["업체명", selected.companyName],
    ["전문·일반 구분", selected.drugCategory], ["포장단위", selected.packageUnit],
    ["주성분", selected.mainIngredient], ["저장방법", selected.storageMethod],
    ["성상", selected.appearance], ["허가일자", selected.permitDate],
  ];

  return (
    <div className="drug-picker">
      <form onSubmit={(event) => {
        event.preventDefault();
        search(false);
      }}>
        <label htmlFor="drug-product-query">의약품 검색</label>
        <div className="drug-search-row">
          <input id="drug-product-query" type="search" value={input} maxLength={100}
            placeholder="제품명, 품목코드, 주성분" disabled={disabled}
            onChange={(event) => setInput(event.target.value)} />
          <button className="button" type="submit" disabled={disabled}>검색</button>
        </div>
      </form>
      <label htmlFor="drug-product">식약처 허가 품목</label>
      <select id="drug-product" disabled={disabled || !result?.items.length} value={selected?.itemCode ?? ""}
        onChange={(event) => onSelect(result?.items.find(({ itemCode }) => itemCode === event.target.value) ?? null)}>
        <option value="">품목 선택</option>
        {selected && !result?.items.some(({ itemCode }) => itemCode === selected.itemCode) &&
          <option value={selected.itemCode}>{selected.itemName}</option>}
        {result?.items.map((product) => (
          <option key={product.itemCode} value={product.itemCode}>
            {product.itemName}{product.companyName ? ` · ${product.companyName}` : ""}
          </option>
        ))}
      </select>
      <button className="button small-button drug-mfds-search" type="button"
        disabled={disabled || !input.trim() || searchingMfds}
        onClick={() => search(true)}>
        원하는 품목이 없나요? 식약처에서 검색
      </button>
      {error ? <p className="field-help" role="alert">{error}</p>
        : !result ? <p className="field-help" role="status">{searchingMfds ? "식약처에서 검색 중입니다." : "허가 품목을 불러오는 중입니다."}</p>
        : result.items.length === 0 ? <p className="field-help" role="status">검색 결과가 없습니다.</p>
        : (result.source === "MFDS" || result.hasMore) && (
          <p className="field-help" role="status">
            {result.source === "MFDS" && "식약처 API 조회 결과입니다. "}
            {result.hasMore && "50개까지 표시합니다. 제품명, 품목코드 또는 주성분을 더 자세히 입력해 주세요."}
          </p>
        )}
      {details && (
        <details className="drug-details">
          <summary>제품 허가정보 보기</summary>
          <dl>
            {details.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value || "미제공"}</dd></div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
