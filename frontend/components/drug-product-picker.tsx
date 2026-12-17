"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { DrugProduct } from "../types/api";
import type { DrugSearchCategory, DrugSearchResult } from "../stores/pharmacy-order-store";
import { formatWon } from "./format-won";
import { usePharmacyOrderStore } from "./pharmacy-order-store-provider";
import { useOfferPriceStream } from "./use-offer-price-stream";

const resultsPerPage = 5;
type RegistrationStatus = "submitting" | "completed" | "failed";

const searchCategories = [
  { value: "productName", label: "제품명", example: "예: 타이레놀" },
  { value: "mainIngredient", label: "주성분", example: "예: 아세트아미노펜" },
] as const;

export default function DrugProductPicker({ disabled, canOrder, onOrder, trackInterest = false }: {
  disabled: boolean;
  canOrder: boolean;
  onOrder: (product: DrugProduct, offerId: string) => void;
  trackInterest?: boolean;
}) {
  const snapshot = usePharmacyOrderStore((state) => state.search);
  const setSnapshot = usePharmacyOrderStore((state) => state.setSearch);
  const setSearchPage = usePharmacyOrderStore((state) => state.setSearchPage);
  const inventory = usePharmacyOrderStore((state) => state.inventory);
  const updateOfferPrice = usePharmacyOrderStore((state) => state.updateOfferPrice);
  const updateOfferStock = usePharmacyOrderStore((state) => state.updateOfferStock);
  const [input, setInput] = useState(snapshot?.query ?? "");
  const [category, setCategory] = useState<DrugSearchCategory>(snapshot?.category ?? "productName");
  const [sourcePending, setSourcePending] = useState<"saved" | "MFDS" | null>(null);
  const [error, setError] = useState("");
  const [inputError, setInputError] = useState("");
  const [registrationStatus, setRegistrationStatus] = useState<Partial<Record<string, RegistrationStatus>>>({});
  const searchInput = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(!!snapshot);
  const searchRequest = useRef<AbortController | null>(null);
  const trackedCodes = useRef(new Set<string>());
  const searching = sourcePending !== null;
  const result = snapshot?.result;
  const availableOffers = new Map(
    inventory.filter((offer) => !offer.salesPaused && offer.stock > 0).map((offer) => [offer.id, offer]),
  );
  const rows = (result?.items ?? []).map((product) => ({
    product,
    offers: product.offerIds.flatMap((id) => {
      const offer = availableOffers.get(id);
      return offer ? [offer] : [];
    }),
  }));
  const results = result?.source === "MFDS" ? rows : rows.filter(({ offers }) => offers.length > 0);
  const pageCount = Math.max(1, Math.ceil(results.length / resultsPerPage));
  const page = Math.min(snapshot?.page ?? 1, pageCount);
  const startIndex = (page - 1) * resultsPerPage;
  const visibleResults = results.slice(startIndex, startIndex + resultsPerPage);
  const subscribedOfferIds = result?.source === "saved" && canOrder && !disabled
    ? visibleResults.flatMap(({ offers }) => offers[0] ? [offers[0].id] : []).sort().join(",")
    : "";
  const canSearchMfds = result?.source === "saved"
    && input.trim() === snapshot?.query && category === snapshot.category;
  const currentCategory = category === "productName" ? searchCategories[0] : searchCategories[1];

  useEffect(() => {
    if (!disabled && restoreFocus.current) {
      searchInput.current?.focus();
      restoreFocus.current = false;
    }
  }, [disabled]);

  useEffect(() => () => searchRequest.current?.abort(), []);

  useOfferPriceStream(subscribedOfferIds, updateOfferPrice, updateOfferStock);

  async function search(forceMfds: boolean) {
    if (searchRequest.current) return;
    const query = input.trim();
    if (!query) {
      setInputError(`${currentCategory.label}을 입력해 주세요.`);
      searchInput.current?.focus();
      return;
    }

    const listedItemCodes = forceMfds ? new Set(results.map(({ product }) => product.itemCode)) : null;
    const controller = new AbortController();
    searchRequest.current = controller;
    setInputError("");
    setError("");
    if (!forceMfds) setSnapshot(null);
    setSourcePending(forceMfds ? "MFDS" : "saved");

    const params = new URLSearchParams({ category, q: query });
    const endpoint = `/api/catalog/drug-products${forceMfds ? "/mfds" : ""}?${params}`;
    const failureMessage = forceMfds
      ? "식약처 검색에 실패했어요. 다시 시도해 주세요."
      : "발주 품목을 불러오지 못했어요. 다시 검색해 주세요.";

    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
      if (!response.ok) {
        const body = response.status === 400 ? await response.json().catch(() => null) : null;
        if (!controller.signal.aborted) setError(typeof body?.message === "string" ? body.message : failureMessage);
        return;
      }
      const data: DrugSearchResult = await response.json();
      if (!controller.signal.aborted) {
        const items = listedItemCodes
          ? data.items.filter((product) => !listedItemCodes.has(product.itemCode))
          : data.items;
        setSnapshot({ category, query, result: { ...data, items }, page: 1 });
      }
    } catch {
      if (!controller.signal.aborted) setError(failureMessage);
    } finally {
      if (!controller.signal.aborted) setSourcePending(null);
      searchRequest.current = null;
    }
  }

  async function requestRegistration(itemCode: string) {
    setRegistrationStatus((current) => ({ ...current, [itemCode]: "submitting" }));
    try {
      const response = await fetch("/api/members/pharmacy-product-registration-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemCode }),
      });
      if (response.status === 401) window.location.replace("/account");
      setRegistrationStatus((current) => ({ ...current, [itemCode]: response.status === 201 ? "completed" : "failed" }));
    } catch {
      setRegistrationStatus((current) => ({ ...current, [itemCode]: "failed" }));
    }
  }

  function recordInterest(product: DrugProduct) {
    if (!trackInterest || trackedCodes.current.has(product.itemCode)) return;
    trackedCodes.current.add(product.itemCode);
    void fetch("/api/members/pharmacy-product-interest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemCode: product.itemCode }),
      keepalive: true,
    }).then((response) => {
      if (!response.ok) trackedCodes.current.delete(product.itemCode);
    }).catch(() => trackedCodes.current.delete(product.itemCode));
  }

  return (
    <div className="drug-picker">
      <search>
        <form aria-labelledby="drug-product-search-label" action="/api/catalog/drug-products" method="get" noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void search(false);
          }}>
          <fieldset className="drug-search-category" disabled={disabled}>
            <legend>검색 기준</legend>
            {searchCategories.map((option) => (
              <label key={option.value}>
                <input type="radio" name="category" value={option.value}
                  checked={category === option.value}
                  onChange={() => {
                    setCategory(option.value);
                    setInputError("");
                  }} />
                {option.label}
              </label>
            ))}
          </fieldset>
          <label htmlFor="drug-product-query" id="drug-product-search-label">발주 품목 검색</label>
          <div className="drug-search-row">
            <input ref={searchInput} id="drug-product-query" name="q" type="search" value={input}
              required maxLength={100} placeholder={currentCategory.example} disabled={disabled}
              aria-invalid={inputError ? true : undefined}
              aria-describedby={inputError ? "drug-product-query-error" : undefined}
              onChange={(event) => {
                setInput(event.target.value);
                setInputError("");
              }} />
            <button className="button" type="submit" disabled={disabled || searching}>검색</button>
          </div>
          {inputError && <p className="field-help drug-search-error" id="drug-product-query-error" role="alert">{inputError}</p>}
        </form>
      </search>
      {error && <p className="field-help" role="alert">{error}</p>}
      {searching && (
        <p className="field-help" role="status">
          {sourcePending === "MFDS" ? "식약처에서 검색 중이에요." : "발주 품목을 검색 중이에요."}
        </p>
      )}
      {result && (
        <section className="drug-results" aria-labelledby="drug-results-title">
          <div className="drug-results-heading">
            <h2 id="drug-results-title">{result.source === "MFDS" ? "식약처 허가정보" : "발주 가능 품목"}</h2>
            <p className="muted" role="status">
              {results.length ? `${results.length}건`
                : result.source === "MFDS" ? "추가로 표시할 허가 품목이 없어요." : "검색 결과에 발주 가능한 품목이 없어요."}
            </p>
          </div>
          {result.hasMore && <p className="muted drug-result-limit">받아온 결과만 표시해요. 원하는 제품이 없으면 검색어를 더 자세히 입력해 주세요.</p>}
          {!!results.length && (
            <ul className="drug-results-list">
              {visibleResults.map(({ product, offers }) => (
                <li key={product.itemCode} className="drug-result">
                  <div className="drug-result-header">
                    <div className="drug-result-info">
                      <h3>{product.itemName}</h3>
                      <p className="muted">{[product.companyName, product.mainIngredient].filter(Boolean).join(" · ")}</p>
                      <details className="drug-details" onToggle={(event) => {
                        if (event.currentTarget.open) recordInterest(product);
                      }}>
                        <summary>허가정보 보기</summary>
                        <dl>
                          <div><dt>허가 업체</dt><dd>{product.companyName || "미제공"}</dd></div>
                          <div><dt>주성분</dt><dd>{product.mainIngredient || "미제공"}</dd></div>
                          <div><dt>품목코드</dt><dd>{product.itemCode}</dd></div>
                          <div><dt>전문·일반</dt><dd>{product.drugCategory || "미제공"}</dd></div>
                          <div><dt>포장단위</dt><dd>{product.packageUnit || "미제공"}</dd></div>
                          <div><dt>저장방법</dt><dd>{product.storageMethod || "미제공"}</dd></div>
                          <div><dt>성상</dt><dd>{product.appearance || "미제공"}</dd></div>
                          <div><dt>허가일자</dt><dd>{product.permitDate || "미제공"}</dd></div>
                        </dl>
                      </details>
                    </div>
                    <div className={product.offerIds.length ? "drug-result-actions" : "drug-result-actions drug-registration-actions"}>
                      <span className={offers.length ? "drug-offer-count" : "muted"}>
                        {offers.length ? `판매처 ${new Set(offers.map((offer) => offer.supplier)).size}곳`
                          : product.offerIds.length ? "현재 발주 불가" : "등록 판매처 없음"}
                      </span>
                      {!product.offerIds.length && (registrationStatus[product.itemCode] === "completed" ? (
                        <span className="drug-offer-count" role="status">요청 완료</span>
                      ) : (
                        <button type="button" className="button small-button"
                          disabled={disabled || !canOrder || registrationStatus[product.itemCode] === "submitting"}
                          aria-label={`${product.itemName} 등록 요청`}
                          onClick={() => void requestRegistration(product.itemCode)}>
                          {registrationStatus[product.itemCode] === "submitting" ? "요청 중…" : "등록 요청"}
                        </button>
                      ))}
                      {!!offers.length && (
                        <>
                          <span aria-live="polite" aria-atomic="true">
                            {offers.length > 1 && <span className="muted">{offers[0].supplier} · </span>}
                            {offers[0].unitPriceKrw == null
                              ? <span className="muted">판매가 미등록</span>
                              : <>포장당 <strong>{formatWon(offers[0].unitPriceKrw)}</strong></>}
                          </span>
                          <button type="button" className="button primary" disabled={!canOrder || disabled}
                            aria-label={`${product.itemName} 발주 준비`}
                            onClick={() => { recordInterest(product); onOrder(product, offers[0].id); }}>
                            발주 준비 <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {!product.offerIds.length && registrationStatus[product.itemCode] === "failed" && (
                    <p className="field-help" role="alert">요청에 실패했어요. 다시 시도해 주세요.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {pageCount > 1 && (
            <nav className="drug-result-pagination" aria-label="품목 검색 결과 페이지">
              <button type="button" className="button small-button" disabled={page === 1}
                onClick={() => setSearchPage(page - 1)}>이전</button>
              <span className="muted" role="status" aria-label={`전체 ${pageCount}페이지 중 ${page}페이지`}>
                {page} / {pageCount}
              </span>
              <button type="button" className="button small-button" disabled={page === pageCount}
                onClick={() => setSearchPage(page + 1)}>다음</button>
            </nav>
          )}
          {canSearchMfds && (
            <div className="drug-mfds-search">
              <span className="muted">원하는 약이 없으신가요?</span>
              <button className="button small-button" type="button"
                disabled={disabled || searching} onClick={() => void search(true)}>
                식약처에서 검색
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}


