# 결제 승인과 예약 포장 확정

```mermaid
flowchart TD
    A["prepare · 포장 행에 결제 ID 기록"] --> B["예약 커밋 · 행 잠금 해제"]
    B --> C["confirm · 결제 소유권과 금액 확인"]
    C --> D{"이미 PAID?"}
    D -->|예| E["기존 주문 ID 반환"]
    D -->|아니요| F{"예약 수량 = 주문 수량?"}
    F -->|아니요| G["409 · 토스 승인 호출 전 중단"]
    F -->|예| H["토스 승인 요청 및 응답 검증"]
    H --> I{"발주 접수 성공?"}
    I -->|아니요| J["기존 결제 취소 흐름"]
    I -->|예| K["다음 작업 · 예약 포장 소비 호출"]
    K --> L{"삭제 행 수 = 주문 수량?"}
    L -->|예| M["결제를 PAID로 저장하고 DB 커밋"]
    L -->|아니요| N["예외 발생 · 주문과 재고 DB 변경 롤백"]
    classDef next fill:#d1fae5,stroke:#047857,color:#064e3b
    class K,L next
```

현재 `consumeReservedStockUnits`는 `offerId + reservedByPaymentId`가 일치하는 포장을 삭제하고 행 수를 돌려준다. `confirm`에는 아직 호출이 연결되지 않았다.

1. 승인 전 두 번째 `countReservedStockUnits` 호출을 제거한다.
2. 기존 `try/catch` 다음과 `saveApproval` 사이에서 `acceptedId`가 있을 때만 포장 소비를 호출한다. 같은 `runner`를 넘긴다.
3. 삭제 행 수가 다르면 기존 `catch` 바깥에서 예외를 던진다. DB 롤백 이후 토스 승인 상태의 조회와 복구는 후속 작업이다.
