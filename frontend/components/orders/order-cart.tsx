import { ShoppingCart, Trash2 } from "lucide-react";
import type { CartLine } from "../../stores/pharmacy-order-store";
import { formatWon } from "../format-won";
import { Button } from "../ui/button";
import styles from "./order-cart.module.css";

type Props = {
  cart: CartLine[];
  onRemove: (offerId: string) => void;
};

export default function OrderCart({ cart, onRemove }: Props) {
  // The inventory API currently exposes the supplier's display name for grouping.
  const suppliers = new Map<string, CartLine[]>();
  for (const line of cart) {
    const group = suppliers.get(line.supplier);
    if (group) group.push(line);
    else suppliers.set(line.supplier, [line]);
  }
  const total = cart.reduce((sum, line) => sum + line.unitPriceKrw * line.quantity, 0);

  return (
    <section className={`panel ${styles.cart}`} id="order-cart" aria-labelledby="order-cart-title">
      <header className={styles.header}>
        <span className={styles.icon}><ShoppingCart size={20} aria-hidden="true" /></span>
        <h2 id="order-cart-title">발주 장바구니</h2>
        <span className={styles.count}>{cart.length}개 품목</span>
      </header>
      {!cart.length ? <p className={styles.empty}>품목을 검색한 뒤 장바구니에 담아 주세요.</p> : (
        <>
          <div className={styles.suppliers}>
            {Array.from(suppliers, ([supplier, lines]) => (
              <section key={supplier} className={styles.supplier}>
                <h3>{supplier}</h3>
                <ul>
                  {lines.map((line) => (
                    <li key={line.offerId} className={styles.line}>
                      <div className={styles.product}>
                        <strong>{line.name}</strong>
                        <span>{line.specification}</span>
                        <span>{line.quantity}포장 × {formatWon(line.unitPriceKrw)}</span>
                      </div>
                      <Button type="button" variant="ghost" size="icon" className={styles.remove}
                        onClick={() => onRemove(line.offerId)}
                        aria-label={`${line.name} ${line.specification} 삭제`} title="품목 삭제">
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className={styles.subtotal}>
                  <span>공급처 소계</span>
                  <strong>{formatWon(lines.reduce((sum, line) => sum + line.unitPriceKrw * line.quantity, 0))}</strong>
                </div>
              </section>
            ))}
          </div>
          <footer className={styles.footer}>
            <div className={styles.total}><strong>예상 합계</strong><strong>{formatWon(total)}</strong></div>
            <p>담을 때의 단가 기준이에요. 묶음 결제는 준비 중이에요.</p>
          </footer>
        </>
      )}
    </section>
  );
}
