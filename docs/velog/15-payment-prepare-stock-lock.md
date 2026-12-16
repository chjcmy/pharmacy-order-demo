# 온유 개발기 15편 · 같은 결제 요청이 포장 6개를 잡았다

3포장을 주문했는데 같은 결제 준비 요청을 다시 보내자 6포장이 예약됐다. 결제 요청은 한 건이었다. `ON CONFLICT`로 결제 행의 중복 저장은 막았지만, 그 뒤에 매번 새 포장을 골랐다. 같은 결제 요청에 이미 필요한 포장이 잡혀 있으면 기존 주문번호와 금액을 돌려주도록 바꿨다.

## ERD · 포장은 결제 요청 ID로 연결한다

판매 품목 하나에 포장 행이 여러 개 있다. `reserved_by_payment_id`가 비어 있으면 다른 요청이 확보할 수 있다. 이번 작업에선 3포장을 확보하면 세 행 모두에 같은 결제 요청 ID를 기록했다.

```mermaid
erDiagram
    SUPPLIER_OFFERS ||--o{ SUPPLIER_OFFER_STOCK_UNITS : "포장 단위"
    ORDER_PAYMENTS o|--o{ SUPPLIER_OFFER_STOCK_UNITS : "예약"
    SUPPLIER_OFFERS {
        text id PK
        integer stock
    }
    SUPPLIER_OFFER_STOCK_UNITS {
        text offer_id PK,FK
        bigint unit_id PK
        uuid reserved_by_payment_id FK
    }
    ORDER_PAYMENTS {
        uuid id PK
        jsonb input
        bigint amount
        text status
    }
```

## 워크플로우 · 포장을 찾는 쿼리에서 잠근다

`prepare()`는 품목명, 단가, 판매 중지 여부, 총재고만 조회한다. 재고 화면에서 쓰던 조회를 그대로 호출했을 때는 사진과 식약처 정보까지 따라왔다. 결제에 필요한 필드만 가져오도록 조회를 분리했다.

트랜잭션이 시작되면 같은 `runner`로 `PENDING` 결제 요청을 저장하고, 이미 예약된 포장의 수를 확인한다. 새 포장은 `FOR UPDATE SKIP LOCKED`로 조회한다. 요청 수량만큼 잠근 뒤 한 번의 `UPDATE`로 결제 ID를 기록하고 `affected`를 검사한다. 잡은 수량이나 갱신 수가 다르면 롤백한다.

```mermaid
flowchart TD
    A["결제 준비 · 단가와 판매 상태 확인"] --> B["트랜잭션 · PENDING 저장 및 기존 예약 조회"]
    B --> C{"기존 예약 수량"}
    C -->|"요청 수량과 같음"| H["기존 응답 반환"]
    C -->|"0행"| D["FOR UPDATE SKIP LOCKED로 가용 포장 선택"]
    C -->|"그 밖의 수량"| G["409 · 롤백"]
    D --> E{"요청한 행을 모두 잠갔나?"}
    E -->|"아니요"| G
    E -->|"예"| F["한 번의 UPDATE로 결제 ID 기록 · affected 확인"]
    F -->|"일치"| I["커밋 후 결제 준비 응답"]
    F -->|"불일치"| G
```

## 시퀀스 · 온유의 prepare는 토스 호출 전에 끝난다

```mermaid
sequenceDiagram
    participant B as 약국 브라우저
    participant O as 온유 백엔드
    participant P as PostgreSQL
    participant T as 토스페이먼츠
    B->>O: 결제 준비
    O->>P: 결제 요청 저장 및 포장 예약
    P-->>O: 커밋
    O-->>B: 주문번호와 금액
    B->>T: requestPayment
    T-->>B: 인증 성공 URL과 paymentKey
    B->>O: payment-confirm
    O->>T: 금액 검증 후 승인 요청
    T-->>O: 승인 결과
```

## 내가 배운 것

- `ON CONFLICT`는 INSERT 중 같은 키의 행을 만났을 때 실행된다. 결제 요청 한 건을 보장해도, 그 뒤에 실행하는 예약 작업의 중복은 별도로 막아야 했다.
- `runner.manager.getRepository()`로 가져온 Repository는 현재 트랜잭션을 사용한다. 결제 요청 저장과 포장 갱신을 같은 `runner`에 맡기니, 중간에 실패했을 때 같이 롤백할 수 있었다.
- `FOR UPDATE SKIP LOCKED`는 이미 잠긴 포장을 건너뛴다. 그래서 3개를 요청해도 2행만 올 수 있다. SELECT가 잠근 수와 UPDATE가 실제로 바꾼 수를 각각 검사하는 이유다.
- 카드 인증이 끝나면 토스가 브라우저에 `paymentKey`를 돌려준다. 결제를 승인해 달라는 요청은 금액을 대조한 온유 백엔드가 토스에 보낸다.

임시 PostgreSQL에서 같은 요청을 동시에 두 번 보내고 다시 재시도해도 응답이 같고 예약이 3행으로 유지되는 걸 확인했다. 재고가 부족할 때 결제 요청과 포장 변경이 함께 롤백되는 것도 확인했다. 승인 단계에서 예약 포장을 검증하고 발주에 확정하는 작업과 만료된 예약을 푸는 작업은 다음 단계다.

토스의 요청·인증·승인 순서는 공식 문서를 참고했다. [토스페이먼츠 결제 흐름](https://docs.tosspayments.com/guides/v2/get-started/payment-flow)
