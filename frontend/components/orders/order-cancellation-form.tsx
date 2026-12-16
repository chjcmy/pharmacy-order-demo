import { useId } from "react";

type Props = {
  shipped: boolean;
  pending: boolean;
  disabled: boolean;
  company?: boolean;
  onCancel: (reason: string) => void;
};

export default function OrderCancellationForm({ shipped, pending, disabled, company = false, onCancel }: Props) {
  const formId = useId();
  return (
    <details className="order-cancellation">
      <summary id={formId}>{company ? "발주 취소" : "발주 취소 신청"}</summary>
      <form className="return-form" aria-labelledby={formId} aria-busy={pending}
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (reason) onCancel(reason);
          else {
            const field = event.currentTarget.elements.namedItem("reason") as HTMLTextAreaElement;
            field.setCustomValidity("취소 사유를 입력해 주세요.");
            field.reportValidity();
          }
        }}>
        <p id={`${formId}-help`} className="field-help">
          {company ? "취소하면 사유가 약국에 표시되고, 발주에 차감된 재고가 복구됩니다." : shipped
            ? "공급처가 택배사에 회송을 요청해 상품을 공급처로 돌려보냅니다."
            : "택배사 인계 전이면 취소하고, 이미 인계됐으면 공급처로 회송을 요청합니다."}
        </p>
        <label htmlFor={`${formId}-reason`}>취소 사유 (필수)</label>
        <textarea id={`${formId}-reason`} name="reason" required maxLength={500} rows={2}
          disabled={pending} onInput={(event) => event.currentTarget.setCustomValidity("")} />
        <button type="submit" className="button secondary" disabled={disabled} aria-describedby={`${formId}-help`}>
          {pending ? "처리 중…" : company ? "발주 취소 확정" : "취소 사유 제출"}
        </button>
      </form>
    </details>
  );
}
