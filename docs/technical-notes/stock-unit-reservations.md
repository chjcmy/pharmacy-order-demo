# 공급처 재고를 포장 단위 행으로 예약하기

현재 발주 서비스는 `supplier_offers.stock`에 저장된 포장 수량을 기준으로 처리한다. 새 PostgreSQL 테이블 `supplier_offer_stock_units`는 판매 품목의 포장 한 개를 한 행으로 표현한다. 품목의 실제 재고가 5포장이면 예약용 행을 5개 만들 수 있다. `reserved_by_payment_id`가 비어 있으면 가용 행이고, 값이 있으면 그 결제 요청에 예약된 행이다.

```mermaid
erDiagram
    SUPPLIER_OFFERS ||--o{ SUPPLIER_OFFER_STOCK_UNITS : "포장 단위"
    ORDER_PAYMENTS o|--o{ SUPPLIER_OFFER_STOCK_UNITS : "결제 전 예약"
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
        text status
    }
```

[기존 재고 이관 마이그레이션](../../backend/src/database/migrations/backfill-supplier-offer-stock-units.ts)은 판매 품목별로 기존 총재고와 현재 포장 단위 행 수의 차이만큼 가용 행을 추가한다. 이미 있는 행은 보존하고, 행 수가 기존 총재고를 넘으면 이관을 중단한다. 임시 PostgreSQL에서 일부 적재된 품목, 재고가 없는 품목, 불일치 거부, 재실행을 확인했다. 개발 DB에는 2026년 12월 8일 적용됐고, 판매 품목 3개의 22포장이 22행과 일치했다.

공급처 재고 추가는 기존 총재고와 포장 단위 행을 같은 트랜잭션에서 갱신한다. 발주 차감과 취소 복원은 아직 기존 총재고를 사용한다. 포장 단위 행을 예약 가능한 재고의 기준으로 쓰기 전에 해당 경로도 새 구조에 연결해야 한다.

[재고 단위 엔티티](../../backend/src/inventory/shared/persistence/supplier-offer-stock-unit.entity.ts)로 포장 단위 행을 매핑한다. [테이블 마이그레이션](../../backend/src/database/migrations/add-supplier-offer-stock-units.ts)은 TypeORM의 `Table` API를 사용한다. 임시 PostgreSQL에서 마이그레이션 적용·되돌리기와 Repository를 통한 재고 행 2건 생성·조회를 확인했다.

## 결제 준비 시 포장 예약 설계

서버에서 입력과 판매 조건을 확인한 뒤, PostgreSQL에서 포장 행을 잠그기 전에 Redis에서 화면용 가용 수량을 임시 차감한다. 요청 키별 임시 차감 기록과 수량 변경을 Redis에서 한 번에 처리한다. 새로운 차감으로 표시 수량이 바뀌면 갱신된 수량을 해당 품목의 SSE 구독자에게 보낸다.

PostgreSQL에서는 결제 요청 저장과 포장 예약을 같은 트랜잭션으로 처리한다. 포장 행을 `FOR UPDATE SKIP LOCKED`로 조회해 다른 트랜잭션이 잠근 행을 건너뛴다. 요청 수량을 모두 확보하면 예약을 커밋하고 Redis에서 임시 차감을 확정한다. 이미 표시 수량에서 뺀 만큼을 다시 차감하지 않는다. 롤백이 확인되면 그 요청이 임시 차감한 수량만 한 번 복구하고 새 수량을 SSE로 보낸다.

같은 요청 키의 재시도는 임시 차감을 재사용하고 PostgreSQL에서 기존 예약을 확인한다. 서버가 중간에 멈춰 예약 결과가 불명확할 때는 해당 요청의 DB 예약 여부를 확인한 뒤 확정하거나 복구한다.

```mermaid
flowchart TD
    A["약국이 결제 준비 요청<br/>판매 품목 · 수량 · 요청 키"] --> B["서버에서 입력과 판매 조건 검증"]
    B --> C["Redis에서 요청 키별 임시 차감<br/>표시 수량이 바뀌면 SSE 전송"]
    C --> D

    subgraph TX["PostgreSQL 트랜잭션"]
        direction TB
        D["결제 요청 저장 또는 조회<br/>같은 요청 키의 기존 예약 확인"] --> E{"이미 예약됐거나<br/>요청 수량 전부 확보했나?<br/>신규 예약은 FOR UPDATE SKIP LOCKED"}
        E -->|"확보"| F["포장 행에 결제 ID 기록 후 커밋<br/>기존 예약이면 그대로 사용"]
        E -->|"부족 또는 예약 실패"| G["롤백"]
    end

    F --> H["Redis 임시 차감 확정<br/>표시 수량 유지"]
    H --> I["결제 준비 완료 응답"]
    G --> J["이 요청의 차감분 복구<br/>새 수량 SSE 전송"]
    J --> K["결제 준비 실패 응답"]

    classDef action fill:#fff,stroke:#9caba9,color:#172b29;
    classDef decision fill:#f1f7f6,stroke:#578779,color:#172b29;
    classDef success fill:#e3f3eb,stroke:#49856b,color:#164b34;
    classDef failure fill:#fcefed,stroke:#af635b,color:#6b2c29;
    class A,B,C,D action;
    class E decision;
    class F,H,I success;
    class G,J,K failure;
    style TX fill:#f7faf9,stroke:#b8c9c4,color:#314a45
```

[결제 준비와 포장 예약 흐름도](../diagrams/onyu-payment-prepare-reservation.svg)

Redis 임시 차감, 포장 예약, 수량 SSE는 구현할 흐름이다. Redis 연결 실패 시 결제 준비를 어떻게 처리할지와 승인 이후 재고 확정·만료 해제는 후속 설계로 남긴다. [Shopify 재고 예약 운영 사례](https://shopify.engineering/scaling-inventory-reservations)
