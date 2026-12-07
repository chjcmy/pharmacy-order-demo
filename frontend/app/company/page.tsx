"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ClipboardList, Menu, Package, Plus, Truck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import type { CompanyOfferPriceResponse, Inventory, Member } from "../../types/api";
import OfferPhoto from "../../components/offer-photo";
import { formatWon } from "../../components/format-won";
import styles from "../account/account.module.css";
import CompanyOrdersPanel, { type CompanyOrder, type CompanyOrderAction } from "./company-orders-panel";
import CompanyReturnsPanel from "./company-returns-panel";
import ui from "./company.module.css";

type CompanyProduct = { itemCode: string; itemName: string; packageUnits: string[] };
const sections = [
  { id: "orders", label: "받은 발주", icon: ClipboardList },
  { id: "returns", label: "반품 요청", icon: Truck },
  { id: "offers", label: "판매 품목", icon: Package },
  { id: "register", label: "판매 품목 등록", icon: Plus },
] as const;
type Section = (typeof sections)[number]["id"];
const companyLogin = "/account?accountType=company";

export default function CompanyPage() {
  const router = useRouter();
  const [section, setSection] = useState<Section>("orders");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [company, setCompany] = useState<{ name: string; items: Inventory[]; products: CompanyProduct[] } | null>(null);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [saving, setSaving] = useState(false);
  const [orders, setOrders] = useState<CompanyOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderActionId, setOrderActionId] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderNotice, setOrderNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [specification, setSpecification] = useState("");
  const [stock, setStock] = useState("");
  const [initialUnitPrice, setInitialUnitPrice] = useState("");
  const selected = company?.products.find((product) => product.itemCode === itemCode);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    async function load() {
      const profile = await fetch("/api/members/me", options);
      if (controller.signal.aborted) return;
      if (profile.status === 401) return router.replace(companyLogin);
      if (!profile.ok) throw new Error();
      const member: Member = await profile.json();
      if (member.accountType === "admin") return router.replace("/admin");
      if (member.accountType !== "company") return router.replace("/");
      const [offers, catalog, received] = await Promise.all([
        fetch("/api/members/company-offers", options),
        fetch("/api/members/company-products", options),
        fetch("/api/members/company-orders", options),
      ]);
      if (controller.signal.aborted) return;
      if (offers.status === 401 || catalog.status === 401 || received.status === 401) return router.replace(companyLogin);
      if (!offers.ok || !catalog.ok) throw new Error();
      const [items, products]: [Inventory[], CompanyProduct[]] = await Promise.all([offers.json(), catalog.json()]);
      if (!controller.signal.aborted) {
        setCompany({ name: member.companyName, items, products });
        if (received.ok) setOrders(await received.json());
        else setOrderError("받은 주문을 불러오지 못했습니다.");
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError("제약사 판매 품목을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [router]);

  async function refreshOrders() {
    setLoadingOrders(true);
    setOrderError("");
    setOrderNotice("");
    try {
      const response = await fetch("/api/members/company-orders", { cache: "no-store" });
      if (response.status === 401) return router.replace(companyLogin);
      if (!response.ok) throw new Error();
      setOrders(await response.json());
    } catch {
      setOrderError("받은 주문을 불러오지 못했습니다.");
    } finally {
      setLoadingOrders(false);
    }
  }

  async function updateOrder(orderId: string, action: CompanyOrderAction | "cancel", reason?: string) {
    if (orderActionId || loadingOrders || loggingOut) return;
    const ship = action === "ship";
    setOrderNotice("");
    setOrderActionId(orderId);
    setOrderError("");
    try {
      const endpoint = ship ? "company-ship-order" : action === "cancel" ? "company-cancel-order" : "company-return-shipment";
      const response = await fetch(`/api/members/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ship ? { orderId } : action === "cancel" ? { orderId, reason } : { orderId, action }),
      });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "주문 상태를 변경하지 못했습니다.");
      setOrders((current) => current.map((order) => order.id !== orderId ? order : ship
        ? { ...order, shippedAt: result.shippedAt } : { ...order, cancellation: result.cancellation }));
      setOrderNotice(ship ? "택배사 인계를 기록했어요." : action === "cancel" ? "발주를 취소했어요." : action === "dispatch"
        ? "택배사의 회송 접수를 기록했어요." : "공급처 도착을 확인했어요. 환불 처리 대기로 변경했습니다.");
    } catch (failure) {
      setOrderError(failure instanceof Error ? failure.message : "주문 상태를 변경하지 못했습니다.");
    } finally {
      setOrderActionId("");
    }
  }

  async function registerOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loggingOut || !itemCode || !specification || stock === "") return;
    const unitPriceKrw = Number(initialUnitPrice);
    if (!Number.isInteger(unitPriceKrw) || unitPriceKrw < 1 || unitPriceKrw > 2_147_483_647) {
      setError("포장당 단가는 1~2,147,483,647원 사이의 정수로 입력해 주세요.");
      return;
    }
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemCode, specification, stock: Number(stock), unitPriceKrw }),
      });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "등록에 실패했습니다.");
      const items: Inventory[] = result.items;
      setCompany((current) => current && { ...current, items });
      setNotice(result.created ? "판매 품목을 등록했습니다." : "이미 등록된 포장 단위입니다.");
      if (result.created) {
        setStock("");
        setInitialUnitPrice("");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "판매 품목을 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function updateOfferAvailability(item: Inventory) {
    if (saving || loggingOut) return;
    const salesPaused = !item.salesPaused;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offer-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId: item.id, salesPaused }),
      });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "판매 상태를 변경하지 못했습니다.");
      setCompany((current) => current && { ...current, items: result });
      setNotice(salesPaused ? "일시 품절로 변경했어요." : "판매를 재개했어요.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "판매 상태를 변경하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function addOfferStock(event: FormEvent<HTMLFormElement>, item: Inventory) {
    event.preventDefault();
    if (saving || loggingOut) return;
    const form = event.currentTarget;
    const quantity = Number(new FormData(form).get("quantity"));
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offer-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId: item.id, expectedStock: item.stock, quantity }),
      });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (response.status === 409) {
        const current = await fetch("/api/members/company-offers", { cache: "no-store" });
        if (current.status === 401) return router.replace(companyLogin);
        if (!current.ok) throw new Error("현재 재고를 불러오지 못했어요. 화면을 새로고침해 주세요.");
        const items: Inventory[] = await current.json();
        setCompany((state) => state && { ...state, items });
      }
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "재고를 추가하지 못했습니다.");
      setCompany((current) => current && { ...current, items: result });
      form.reset();
      setNotice(`재고 ${quantity}개를 추가했어요.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "재고를 추가하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function saveOfferPrice(event: FormEvent<HTMLFormElement>, offer: Inventory) {
    event.preventDefault();
    if (saving || loggingOut) return;
    const unitPriceKrw = Number(new FormData(event.currentTarget).get("unitPriceKrw"));
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offer-price", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId: offer.id, unitPriceKrw }),
      });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "판매가를 저장하지 못했어요.");
      const priceUpdate: CompanyOfferPriceResponse = result;
      setCompany((current) => current && {
        ...current,
        items: current.items.map((item) => item.id === priceUpdate.offerId
          ? { ...item, unitPriceKrw: priceUpdate.newPrice }
          : item),
      });
      setNotice(`포장당 판매가를 ${formatWon(priceUpdate.newPrice)}으로 저장했어요.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "판매가를 저장하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadOfferPhoto(event: FormEvent<HTMLFormElement>, offer: Inventory) {
    event.preventDefault();
    if (saving || loggingOut) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const photo = body.get("photo");
    if (!(photo instanceof File) || photo.size === 0) {
      setError("판매 품목 사진을 선택해 주세요.");
      return;
    }
    if (photo.size > 2 * 1024 * 1024) {
      setError("2MB 이하 사진을 선택해 주세요.");
      return;
    }
    body.set("offerId", offer.id);
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offer-photo", { method: "POST", body });
      if (response.status === 401) return router.replace(companyLogin);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "사진을 저장하지 못했습니다.");
      setCompany((current) => current && { ...current, items: result });
      form.reset();
      setNotice("판매 품목 사진을 저장했어요.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "사진을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      const response = await fetch("/api/members/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      router.replace(companyLogin);
    } catch {
      setError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
      setLoggingOut(false);
    }
  }

  return (
    <div className={ui.shell}>
      <header className={`topbar ${ui.topbar}`}>
        <div className={ui.headerGroup}>
          {company && (
            <div className={ui.navigation}
              onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && menuOpen) {
                  setMenuOpen(false);
                  menuButton.current?.focus();
                }
              }}>
              <button ref={menuButton} type="button" className={ui.menuButton} aria-controls="company-navigation"
                aria-expanded={menuOpen} aria-label={menuOpen ? "제약사 메뉴 닫기" : "제약사 메뉴 열기"}
                onClick={() => setMenuOpen(!menuOpen)}>
                {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
              </button>
              <nav className={ui.navigationList} id="company-navigation" aria-label="제약사 업무" hidden={!menuOpen}>
                {sections.map(({ id, label, icon: Icon }) => (
                  <button key={id} type="button" aria-current={section === id ? "true" : undefined}
                    onClick={() => {
                      setSection(id);
                      setMenuOpen(false);
                      menuButton.current?.focus();
                    }}>
                    <Icon size={17} aria-hidden="true" /> {label}
                  </button>
                ))}
              </nav>
            </div>
          )}
          <strong>제약사 워크스페이스</strong>
        </div>
        {company && <button className="account-control" onClick={logout} disabled={loggingOut || saving || !!orderActionId}>
          {loggingOut ? "처리 중…" : "로그아웃"}
        </button>}
      </header>
      <main>
        {error && <p className="account-error" role="alert">{error}</p>}
        {!company && (error ? <Link href={companyLogin}>로그인 화면으로 돌아가기</Link> : <p role="status">제약사 정보를 불러오는 중입니다.</p>)}
        {company && (
          <>
            <h1>{company.name}</h1>
            <div hidden={section !== "orders"}>
              <CompanyOrdersPanel orders={orders} loading={loadingOrders} orderActionId={orderActionId}
                loggingOut={loggingOut} error={orderError} notice={orderNotice}
                onRefresh={() => void refreshOrders()} onAction={(orderId, action) => void updateOrder(orderId, action)}
                onCancel={(orderId, reason) => void updateOrder(orderId, "cancel", reason)} />
            </div>
            {section === "returns" && <CompanyReturnsPanel disabled={loggingOut} />}
            <section className={`panel ${ui.panel}`} aria-labelledby="register-offer-heading" hidden={section !== "register"}>
              <div className="section-title"><h2 id="register-offer-heading">판매 품목 등록</h2></div>
              <form className={`${styles.form} ${ui.offerForm}`} aria-labelledby="register-offer-heading" onSubmit={registerOffer}>
                <label>허가 품목
                  <select required value={itemCode} disabled={saving || loggingOut || !company.products.length} onChange={(event) => {
                    setItemCode(event.target.value);
                    setSpecification("");
                    setStock("");
                    setInitialUnitPrice("");
                  }}>
                    <option value="">{company.products.length ? "품목 선택" : "저장된 회사 허가 품목 없음"}</option>
                    {company.products.map((product) => <option key={product.itemCode} value={product.itemCode}>{product.itemName}</option>)}
                  </select>
                </label>
                <label>포장 단위
                  <select required value={specification} disabled={saving || loggingOut || !selected?.packageUnits.length} onChange={(event) => {
                    setSpecification(event.target.value);
                    setStock("");
                    setInitialUnitPrice("");
                  }}>
                    <option value="">{selected && !selected.packageUnits.length ? "식약처 포장 단위 미제공" : "포장 단위 선택"}</option>
                    {selected?.packageUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                </label>
                <label>초기 재고 (선택한 포장 기준)
                  <input type="number" min={0} max={2147483647} step={1} required value={stock}
                    disabled={saving || loggingOut || !specification} onChange={(event) => setStock(event.target.value)} />
                </label>
                <label>포장당 단가 (원, 필수)
                  <input name="unitPriceKrw" type="number" inputMode="numeric" min={1} max={2_147_483_647} step={1} required
                    value={initialUnitPrice} disabled={saving || loggingOut || !specification}
                    onChange={(event) => setInitialUnitPrice(event.target.value)} />
                </label>
                <p className={`${styles.notice} ${ui.offerNotice}`} role="status" aria-live="polite">{notice}</p>
                <button className="button primary" type="submit" disabled={saving || loggingOut || !specification || stock === ""}>
                  {saving ? "등록 중…" : "판매 품목 등록"}
                </button>
              </form>
            </section>
            <section className={`panel ${ui.panel}`} aria-labelledby="company-offers-heading" hidden={section !== "offers"}>
              <div className="section-title"><h2 id="company-offers-heading">판매 품목</h2></div>
              <p className={notice ? ui.orderNotice : undefined} role="status">{notice}</p>
              {company.items.length === 0 ? <p>등록된 판매 품목이 없습니다.</p> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>품목명</th><th>사진</th><th>판매 규격</th><th>포장당 판매가</th><th>보유 재고</th><th>판매 상태</th><th>상태 변경</th><th>재고 추가</th></tr></thead>
                    <tbody>
                      {company.items.map((item) => (
                        <tr key={item.id}>
                          <td>{item.name}</td>
                          <td>
                            <OfferPhoto offer={item} size={56} />
                            <details className={ui.offerPhotoUpload}>
                              <summary>{item.photoVersion ? "사진 변경" : "사진 등록"}</summary>
                              <form className={ui.offerPhotoForm} aria-label={`${item.name} · ${item.specification} 사진`}
                                onSubmit={(event) => void uploadOfferPhoto(event, item)}>
                                <label>
                                  사진 파일
                                  <input name="photo" type="file" accept="image/jpeg,image/png,image/webp"
                                    required disabled={saving || loggingOut} />
                                </label>
                                <small>JPG, PNG, WebP · 최대 2MB</small>
                                <button type="submit" className="button secondary" disabled={saving || loggingOut}>사진 저장</button>
                              </form>
                            </details>
                          </td>
                          <td>{item.specification}</td>
                          <td>
                            <div>{item.unitPriceKrw == null ? "미등록" : formatWon(item.unitPriceKrw)}</div>
                            <details>
                              <summary>{item.unitPriceKrw == null ? "가격 등록" : "가격 변경"}</summary>
                              <form className={ui.stockAddition} aria-label={`${item.name} · ${item.specification} 판매가`}
                                onSubmit={(event) => void saveOfferPrice(event, item)}>
                                <label>
                                  포장당 가격 (원)
                                  <input key={item.unitPriceKrw ?? "unpriced"} name="unitPriceKrw" type="number" inputMode="numeric"
                                    min={1} max={2147483647} step={1} defaultValue={item.unitPriceKrw ?? ""}
                                    required disabled={saving || loggingOut} />
                                </label>
                                <button type="submit" className="button secondary" disabled={saving || loggingOut}>가격 저장</button>
                              </form>
                            </details>
                          </td>
                          <td>{item.stock}개</td>
                          <td>{item.salesPaused ? "일시 품절" : item.stock === 0 ? "품절" : "판매 중"}</td>
                          <td>
                            <button type="button" className="button secondary" disabled={saving || loggingOut}
                              aria-label={`${item.salesPaused ? "판매 재개" : "일시 품절 처리"} · ${item.name} · ${item.specification}`}
                              onClick={() => void updateOfferAvailability(item)}>
                              {item.salesPaused ? "판매 재개" : "일시 품절 처리"}
                            </button>
                          </td>
                          <td>
                            <form className={ui.stockAddition} aria-label={`${item.name} · ${item.specification} 재고 추가`}
                              onSubmit={(event) => void addOfferStock(event, item)}>
                              <label>
                                입고 수량
                                <input name="quantity" type="number" min={1} max={2147483647} step={1}
                                  required disabled={saving || loggingOut} />
                              </label>
                              <button type="submit" className="button secondary" disabled={saving || loggingOut}>추가</button>
                            </form>
                          </td>
                        </tr>
                      ))}
                    </tbody>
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
