import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import AccountForm from "./account-form";
import styles from "./account.module.css";

export default function AccountPage() {
  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <Link href="/" className={styles.back}><ArrowLeft size={16} /> 발주 관리로 돌아가기</Link>
        <section className={styles.card} aria-label="회원 계정">
          <div className={styles.brand}>
            <span className="brand-mark" aria-hidden="true"><Plus size={24} strokeWidth={3} /></span>
            <strong>온유</strong>
          </div>
          <AccountForm />
        </section>
      </div>
    </main>
  );
}
