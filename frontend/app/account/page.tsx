import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import AccountForm from "./account-form";
import styles from "./account.module.css";
import { adminDemoCredentials } from "../api/members/admin-demo";

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const orderDebug = process.env.NODE_ENV === "development" && process.env.PHARMACY_ORDER_DEBUG === "1";
  const { accountType } = await searchParams;
  const initialAccountType = accountType === "company" || accountType === "admin" ? accountType : "pharmacy";
  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <Link href="/" className={styles.back}><ArrowLeft size={16} /> 발주 관리로 돌아가기</Link>
        <section className={styles.card} aria-label="회원 계정">
          <div className={styles.brand}>
            <span className="brand-mark" aria-hidden="true"><Plus size={24} strokeWidth={3} /></span>
            <strong>온유</strong>
          </div>
          <AccountForm key={initialAccountType} orderDebug={orderDebug} initialAccountType={initialAccountType}
            adminDemoEnabled={adminDemoCredentials() !== null}
            demoLoginEnabled={process.env.DEMO_LOGIN_ENABLED === "true"} />
        </section>
      </div>
    </main>
  );
}
