"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { Member } from "../../types/api";
import styles from "./account.module.css";

type Pharmacy = { id: string; name: string; address: string; coordinates?: { latitude: number; longitude: number } | null };
const emptyBusiness = { registrationNumber: "", openingDate: "", representativeName: "" };
const accountLabels = { pharmacy: "약국", company: "제약사", admin: "관리자" } as const;
const accountPaths = { pharmacy: "/", company: "/company", admin: "/admin" } as const;

export default function AccountForm({ orderDebug, initialAccountType, adminDemoEnabled, demoLoginEnabled }: {
  orderDebug: boolean;
  initialAccountType: Member["accountType"];
  adminDemoEnabled: boolean;
  demoLoginEnabled: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [accountType, setAccountType] = useState<Member["accountType"]>(initialAccountType);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pharmacyName, setPharmacyName] = useState("");
  const [pharmacyAddress, setPharmacyAddress] = useState("");
  const [selectedPharmacy, setSelectedPharmacy] = useState<Pharmacy | null>(null);
  const [matches, setMatches] = useState<Pharmacy[] | null>(null);
  const [manualAddress, setManualAddress] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [business, setBusiness] = useState(emptyBusiness);
  const [businessDocument, setBusinessDocument] = useState<File | null>(null);
  const [readingDocument, setReadingDocument] = useState(false);
  const [documentNotice, setDocumentNotice] = useState("");
  const [documentError, setDocumentError] = useState("");
  const signup = mode === "signup";
  const demoLabel = orderDebug ? "디버깅" : "테스트";

  function toggleMode() {
    setMode(signup ? "login" : "signup");
    setPassword("");
    setNotice("");
    setError("");
  }

  function updatePharmacyName(value: string) {
    setPharmacyName(value);
    setSelectedPharmacy(null);
    setMatches(null);
    setSearchError("");
  }

  function toggleAddressEntry() {
    setManualAddress(!manualAddress);
    setPharmacyAddress("");
    setSelectedPharmacy(null);
    setMatches(null);
    setSearchError("");
    setError("");
  }

  async function readBusinessDocument(file: File) {
    setDocumentNotice("");
    setDocumentError("");
    if (file.size > 5 * 1024 * 1024) {
      setDocumentError("5MB 이하 PDF를 선택해 주세요.");
      return;
    }
    setReadingDocument(true);
    try {
      if (await file.slice(0, 5).text() !== "%PDF-") {
        setDocumentError("사업자등록증 PDF를 선택해 주세요.");
        return;
      }
      setBusinessDocument(file);
      const body = new FormData();
      body.set("document", file);
      const response = await fetch("/api/members/business-document", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) {
        setDocumentError(response.status === 413 ? "5MB 이하 PDF를 선택해 주세요."
          : typeof result.message === "string" ? result.message : "PDF를 읽지 못했어요. 직접 입력해 주세요.");
        return;
      }
      setBusiness({ ...emptyBusiness, ...result });
      setDocumentNotice("PDF에서 읽은 정보를 확인하고, 비어 있거나 틀린 항목을 수정해 주세요.");
    } catch {
      setDocumentError("PDF를 읽지 못했어요. 다시 시도하거나 직접 입력해 주세요.");
    } finally {
      setReadingDocument(false);
    }
  }

  async function searchPharmacies() {
    if (searching || busy) return;
    const query = pharmacyName.trim();
    setMatches(null);
    setSelectedPharmacy(null);
    setError("");
    if (!query) {
      setSearchError("검색할 약국 이름을 입력해 주세요.");
      return;
    }

    setSearchError("");
    setSearching(true);
    try {
      const response = await fetch(`/api/members/pharmacies?${new URLSearchParams({ query })}`);
      if (!response.ok) throw new Error("Pharmacy search failed");
      setMatches(await response.json());
    } catch {
      setSearchError("약국을 검색하지 못했습니다. 다시 검색하거나 주소를 직접 입력해 주세요.");
    } finally {
      setSearching(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || searching || readingDocument) return;
    const address = manualAddress ? pharmacyAddress.trim() : selectedPharmacy?.address;
    if (signup && (!pharmacyName.trim() || !address)) {
      setError(manualAddress ? "약국 이름과 주소를 입력해 주세요." : "약국을 검색해 선택하거나 주소를 직접 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signupInput = { email, password, pharmacyName: selectedPharmacy?.name ?? pharmacyName.trim(), pharmacyAddress: address, business,
        pharmacyCoordinates: manualAddress ? undefined : selectedPharmacy?.coordinates ?? undefined };
      const input = signup ? signupInput : { email, password, accountType };
      const form = signup && businessDocument ? new FormData() : null;
      if (form && businessDocument) {
        form.set("registration", JSON.stringify(signupInput));
        form.set("document", businessDocument);
      }
      const response = await fetch(`/api/members/${mode}`, {
        method: "POST",
        headers: form ? undefined : { "Content-Type": "application/json" },
        body: form ?? JSON.stringify(input),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(typeof body?.message === "string" ? body.message : "요청을 처리하지 못했습니다.");
        return;
      }
      if (signup) {
        setMode("login");
        setPassword("");
        setPharmacyName("");
        setPharmacyAddress("");
        setSelectedPharmacy(null);
        setMatches(null);
        setManualAddress(false);
        setSearchError("");
        setBusiness(emptyBusiness);
        setBusinessDocument(null);
        setDocumentNotice("");
        setDocumentError("");
        setNotice("가입했습니다. 등록한 이메일과 비밀번호로 로그인해 주세요.");
      } else {
        router.replace(accountPaths[accountType]);
      }
    } catch {
      setError("연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function loginDemo(role: Member["accountType"]) {
    if (busy || (role === "admin" && !adminDemoEnabled)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const query = new URLSearchParams({ accountType: role });
      const response = await fetch(`/api/members/demo-login?${query}`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(typeof body?.message === "string" ? body.message : "테스트 계정으로 로그인하지 못했어요.");
        return;
      }
      router.replace(accountPaths[role]);
    } catch {
      setError("연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>{signup ? "약국 회원가입" : `${accountLabels[accountType]} 로그인`}</h1>
      <form className={styles.form} onSubmit={submit}>
        {!signup && (
          <label>
            계정 유형
            <select value={accountType} disabled={busy} onChange={(event) => {
              setAccountType(event.target.value as Member["accountType"]);
              setPassword("");
              setError("");
              setNotice("");
            }}>
              <option value="pharmacy">약국</option>
              <option value="company">제약사</option>
              <option value="admin">관리자</option>
            </select>
          </label>
        )}
        {signup && (
          <div className={styles.pharmacy}>
            <label htmlFor="pharmacy-name">약국 이름</label>
            <div className={styles.searchRow}>
              <input id="pharmacy-name" name="pharmacyName" value={pharmacyName}
                onChange={(event) => updatePharmacyName(event.target.value)}
                onKeyDown={(event) => {
                  if (!manualAddress && event.key === "Enter") {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    event.preventDefault();
                    void searchPharmacies();
                  }
                }}
                autoComplete="organization" maxLength={100} required disabled={busy || searching} />
              {!manualAddress && (
                <button className="button" type="button" onClick={searchPharmacies} disabled={busy || searching}>
                  검색
                </button>
              )}
            </div>
            {searching && <small role="status">약국을 검색하고 있어요.</small>}
            {searchError && <p className={styles.error} role="alert">{searchError}</p>}
            {matches && (
              <>
                <small role="status">
                  {matches.length ? `검색 결과 ${matches.length}개` : "검색 결과가 없어요. 주소를 직접 입력해 주세요."}
                </small>
                {matches.length > 0 && (
                  <ul className={styles.matches} aria-label="약국 검색 결과">
                    {matches.map((pharmacy) => (
                      <li key={pharmacy.id}>
                        <button type="button" disabled={busy} onClick={() => {
                          setSelectedPharmacy(pharmacy);
                          setPharmacyName(pharmacy.name);
                          setMatches(null);
                          setError("");
                          document.getElementById("pharmacy-name")?.focus();
                        }}>
                          <strong>{pharmacy.name}</strong>
                          <small>{pharmacy.address}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
            {selectedPharmacy && <p className={styles.notice} role="status">선택한 약국 주소 · {selectedPharmacy.address}</p>}
            {manualAddress && (
              <label>
                약국 주소
                <input name="pharmacyAddress" value={pharmacyAddress}
                  onChange={(event) => setPharmacyAddress(event.target.value)}
                  autoComplete="street-address" maxLength={250} required disabled={busy} />
              </label>
            )}
            <button className={styles.addressToggle} type="button" onClick={toggleAddressEntry} disabled={busy || searching}>
              {manualAddress ? "약국 검색으로 돌아가기" : "주소 직접 입력"}
            </button>
          </div>
        )}
        {signup && (
          <fieldset className={styles.business} disabled={busy || readingDocument}>
            <legend>사업자 정보</legend>
            <label>
              사업자등록증 PDF
              <input type="file" accept=".pdf,application/pdf" aria-describedby="business-document-hint"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void readBusinessDocument(file);
                }} />
              <small id="business-document-hint">5MB 이하 PDF를 첨부하면 가입 완료 시 서류가 저장돼요. 아래 항목은 직접 입력할 수도 있어요.</small>
            </label>
            {businessDocument && (
              <div>
                <small>{businessDocument.name}</small>{" "}
                <button type="button" className={styles.addressToggle} onClick={() => {
                  setBusinessDocument(null);
                  setDocumentNotice("");
                  setDocumentError("");
                }}>첨부 제거</button>
              </div>
            )}
            {readingDocument && <p className={styles.notice} role="status">사업자등록증을 읽고 있어요.</p>}
            {documentNotice && <p className={styles.notice} role="status">{documentNotice}</p>}
            {documentError && <p className={styles.error} role="alert">{documentError}</p>}
            <label>
              사업자등록번호
              <input name="registrationNumber" inputMode="numeric" maxLength={12} required
                pattern="[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5}" value={business.registrationNumber}
                onChange={(event) => setBusiness({ ...business, registrationNumber: event.target.value })} />
            </label>
            <label>
              개업연월일
              <input type="date" name="openingDate" required value={business.openingDate}
                onChange={(event) => setBusiness({ ...business, openingDate: event.target.value })} />
            </label>
            <label>
              대표자 성명
              <input name="representativeName" maxLength={100} required value={business.representativeName}
                onChange={(event) => setBusiness({ ...business, representativeName: event.target.value })} />
            </label>
          </fieldset>
        )}
        <label>
          이메일
          <input type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)}
            autoComplete="username" autoCapitalize="none" maxLength={254} required disabled={busy} />
        </label>
        <label>
          비밀번호
          <input type="password" name="password" value={password} onChange={(event) => setPassword(event.target.value)}
            autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined}
            maxLength={128} required disabled={busy} aria-describedby={signup ? "password-hint" : undefined} />
          {signup && <small id="password-hint">8자 이상 입력해 주세요.</small>}
        </label>
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {!signup && (process.env.NODE_ENV === "development" || demoLoginEnabled) && (accountType !== "admin" || adminDemoEnabled) && (
          <>
            <p className={styles.notice}>포트폴리오 데모입니다. 테스트 계정으로 바로 둘러보세요. 가상 계정·테스트 결제만 사용합니다.</p>
            <button className="button primary" type="button" onClick={() => loginDemo(accountType)} disabled={busy}>
              {`${accountLabels[accountType]} ${accountType === "admin" ? "테스트" : demoLabel} 계정으로 바로 로그인`}
            </button>
          </>
        )}
        <button className={signup ? "button primary" : "button"} type="submit" disabled={busy || searching || readingDocument}>
          {busy ? "처리 중…" : signup ? "가입하기" : "로그인"}
        </button>
      </form>
      {accountType === "pharmacy" ? <div className={styles.switch}>
        <span>{signup ? "이미 계정이 있나요?" : "약국 계정이 없나요?"}</span>
        <button type="button" onClick={toggleMode} disabled={busy || searching || readingDocument}>{signup ? "로그인" : "회원가입"}</button>
      </div> : <p className={styles.notice}>발급받은 {accountLabels[accountType]} 계정으로 로그인해 주세요.</p>}
    </>
  );
}
