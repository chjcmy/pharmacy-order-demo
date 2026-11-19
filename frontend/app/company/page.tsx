"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ClipboardList, Menu, Package, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Inventory, Member } from "../../types/api";
import styles from "../account/account.module.css";
import CompanyOrdersPanel, { type CompanyOrder } from "./company-orders-panel";
import ui from "./company.module.css";

type CompanyProduct = { itemCode: string; itemName: string; packageUnits: string[] };
const sections = [
  { id: "orders", label: "받은 발주", icon: ClipboardList },
  { id: "offers", label: "판매 품목", icon: Package },
  { id: "register", label: "판매 품목 등록", icon: Plus },
] as const;
type Section = (typeof sections)[number]["id"];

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
  const [shippingId, setShippingId] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderNotice, setOrderNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [specification, setSpecification] = useState("");
  const [stock, setStock] = useState("");
  const selected = company?.products.find((product) => product.itemCode === itemCode);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    async function load() {
      const profile = await fetch("/api/members/me", options);
      if (profile.status === 401) return router.replace("/account");
      if (!profile.ok) throw new Error();
      const member: Member = await profile.json();
      if (member.accountType === "admin") return router.replace("/admin");
      if (member.accountType !== "company") return router.replace("/");
      const [offers, catalog, received] = await Promise.all([
        fetch("/api/members/company-offers", options),
        fetch("/api/members/company-products", options),
        fetch("/api/members/company-orders", options),
      ]);
      if (offers.status === 401 || catalog.status === 401) return router.replace("/account");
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
      if (response.status === 401) return router.replace("/account");
      if (!response.ok) throw new Error();
      setOrders(await response.json());
    } catch {
      setOrderError("받은 주문을 불러오지 못했습니다.");
    } finally {
      setLoadingOrders(false);
    }
  }

  async function shipOrder(orderId: string) {
    if (shippingId || loadingOrders || loggingOut) return;
    setOrderNotice("");
    setShippingId(orderId);
    setOrderError("");
    try {
      const response = await fetch("/api/members/company-ship-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (response.status === 401) return router.replace("/account");
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "출고 처리에 실패했습니다.");
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, shippedAt: result.shippedAt } : order));
      setOrderNotice(`주문 #${orderId.slice(0, 8)}을 출고 완료로 변경했어요.`);
    } catch (failure) {
      setOrderError(failure instanceof Error ? failure.message : "출고 처리에 실패했습니다.");
    } finally {
      setShippingId("");
    }
  }

  async function registerOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loggingOut || !itemCode || !specification || stock === "") return;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/members/company-offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemCode, specification, stock: Number(stock) }),
      });
      if (response.status === 401) return router.replace("/account");
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "등록에 실패했습니다.");
      const items: Inventory[] = result.items;
      setCompany((current) => current && { ...current, items });
      setNotice(result.created ? "판매 품목을 등록했습니다." : "이미 등록된 포장 단위입니다.");
      if (result.created) setStock("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "판매 품목을 등록하지 못했습니다.");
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
      router.replace("/account");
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
        {company && <button className="account-control" onClick={logout} disabled={loggingOut || saving || !!shippingId}>
          {loggingOut ? "처리 중…" : "로그아웃"}
        </button>}
      </header>
      <main>
        {error && <p className="account-error" role="alert">{error}</p>}
        {!company && (error ? <Link href="/account">로그인 화면으로 돌아가기</Link> : <p role="status">제약사 정보를 불러오는 중입니다.</p>)}
        {company && (
          <>
            <h1>{company.name}</h1>
            <div hidden={section !== "orders"}>
              <CompanyOrdersPanel orders={orders} loading={loadingOrders} shippingId={shippingId}
                loggingOut={loggingOut} error={orderError} notice={orderNotice}
                onRefresh={() => void refreshOrders()} onShip={(orderId) => void shipOrder(orderId)} />
            </div>
            <section className={`panel ${ui.panel}`} aria-labelledby="register-offer-heading" hidden={section !== "register"}>
              <div className="section-title"><h2 id="register-offer-heading">판매 품목 등록</h2></div>
              <form className={`${styles.form} ${ui.offerForm}`} onSubmit={registerOffer}>
                <label>허가 품목
                  <select required value={itemCode} disabled={saving || loggingOut || !company.products.length} onChange={(event) => {
                    setItemCode(event.target.value);
                    setSpecification("");
                    setStock("");
                  }}>
                    <option value="">{company.products.length ? "품목 선택" : "저장된 회사 허가 품목 없음"}</option>
                    {company.products.map((product) => <option key={product.itemCode} value={product.itemCode}>{product.itemName}</option>)}
                  </select>
                </label>
                <label>포장 단위
                  <select required value={specification} disabled={saving || loggingOut || !selected?.packageUnits.length} onChange={(event) => {
                    setSpecification(event.target.value);
                    setStock("");
                  }}>
                    <option value="">{selected && !selected.packageUnits.length ? "식약처 포장 단위 미제공" : "포장 단위 선택"}</option>
                    {selected?.packageUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                </label>
                <label>초기 재고 (선택한 포장 기준)
                  <input type="number" min={0} max={2147483647} step={1} required value={stock}
                    disabled={saving || loggingOut || !specification} onChange={(event) => setStock(event.target.value)} />
                </label>
                <p className={`${styles.notice} ${ui.offerNotice}`} role="status" aria-live="polite">{notice}</p>
                <button className="button primary" type="submit" disabled={saving || loggingOut || !specification || stock === ""}>
                  {saving ? "등록 중…" : "판매 품목 등록"}
                </button>
              </form>
            </section>
            <section className={`panel ${ui.panel}`} aria-labelledby="company-offers-heading" hidden={section !== "offers"}>
              <div className="section-title"><h2 id="company-offers-heading">판매 품목</h2></div>
              {company.items.length === 0 ? <p>등록된 판매 품목이 없습니다.</p> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>품목명</th><th>판매 규격</th><th>발주 가능 재고</th></tr></thead>
                    <tbody>
                      {company.items.map((item) => (
                        <tr key={item.id}><td>{item.name}</td><td>{item.specification}</td><td>{item.stock}</td></tr>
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
