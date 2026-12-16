# 약국 발주와 재고 API

모든 요청에 약국 세션이 필요합니다. 주문 ID는 UUID이고, 새 발주의 `itemId`는 식약처 품목코드가 아닌 공급처 판매 항목 ID입니다.

[API 목차](README.md) · [OrdersController](../../backend/src/orders/order-placement/presentation/orders.controller.ts) · [회원 발주](../../backend/src/orders/order-placement/presentation/member-orders.controller.ts) · [주문 상태 처리](../../backend/src/orders/order-lifecycle/presentation/order-lifecycle.controller.ts) · [반품](../../backend/src/orders/order-returns/presentation/order-returns.controller.ts) · [약국 재고](../../backend/src/orders/pharmacy-inventory/presentation/pharmacy-inventory.controller.ts) · [OrdersService](../../backend/src/orders/application/orders.service.ts) · [PostgreSQL 주문 저장소](../../backend/src/orders/persistence/postgres-order.repository.ts)

## `GET /orders`

- **브라우저 경로** `GET /api/members/pharmacy-orders`
- **처리·응답** 세션으로 확인한 약국 ID로 `orders.pharmacy_member_id`를 필터링합니다. 최신 주문 최대 100건의 스냅샷을 `200` 배열로 반환합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/pharmacy-orders
    N->>A: GET /orders + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 약국 ID로 최근 주문 최대 100건 조회
    D-->>A: 주문 스냅샷
    A-->>N: 200 주문 배열
    N-->>B: 주문 이력
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
```

## `GET /orders/:id`

- **브라우저 경로** `GET /api/members/pharmacy-orders?orderId=<UUID>`
- **처리·응답** 주문 ID와 약국 ID가 모두 일치하는 주문을 읽습니다. `200`으로 주문 상세와 처리 이력을 반환합니다. 대상이 없거나 다른 약국의 주문이면 `404`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/pharmacy-orders?orderId=UUID
    N->>A: GET /orders/:id + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 주문 ID와 소유 약국 ID가 일치하는 주문 조회
    D-->>A: 주문 스냅샷과 판매 항목 연결
    A-->>N: 200 주문 상세 또는 404
    N-->>B: 주문 상세
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
```

## `GET /orders/:id/supplier-offers`

- **브라우저 경로** 전용 회원 프록시가 없습니다. Bearer로 NestJS를 호출하거나 일반 rewrite인 `/api/orders/:id/supplier-offers`에 헤더를 넘깁니다.
- **처리·응답** 발주 약국의 주문인지 확인하고, 원주문과 같은 품목·포장 규격의 판매 항목을 조회합니다. 각 항목에 `isOriginalOffer`와 현재 재고로 원주문 수량을 채울 수 있는지 표시하는 `canFulfill`을 포함합니다. 대상이 없으면 `404`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as API 호출자
    participant A as NestJS
    participant D as PostgreSQL
    B->>A: GET /orders/:id/supplier-offers + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 본인 주문과 같은 제품의 공급처 판매 항목 조인
    D-->>A: 원주문 공급처 표시와 수량 충족 여부
    A-->>B: 200 공급처 비교 목록 또는 404
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
```

## 판매가 구독 SSE

Next.js의 스트림 프록시와 발주 화면 구독은 작업본에 구현했습니다. 2026-12-02에 격리된 모의 API로 검색 목록과 발주 정보 확인 화면의 갱신을 검증했습니다. 같은 날 로컬 NestJS에 아래 경로를 직접 요청했을 때 `404`였으며, 제약사 판매가 변경이 실제 약국 화면에 전달되는 검증은 NestJS SSE와 Redis 연동이 필요합니다.

| 항목 | 계약 |
| --- | --- |
| 브라우저 요청 | `GET /api/members/pharmacy-offer-prices?offerIds=<판매항목ID>,<판매항목ID>` |
| NestJS 연결 대상 | `GET /members/pharmacy-offer-prices`에 같은 `offerIds`를 전달합니다. |
| 인증 | Next.js가 HttpOnly 회원 쿠키를 읽어 `Authorization: Bearer <token>`으로 전달합니다. NestJS에서 약국 세션과 품목 조회 범위를 검사하는 부분은 연동 계약입니다. |
| 응답 형식 | `200 text/event-stream`의 `offer-price` 이벤트입니다. `data`에는 `offerId`와 포장당 원화 단가인 `unitPriceKrw`를 넣습니다. 단가 미등록 값은 `null`입니다. |

```text
event: offer-price
data: {"offerId":"sample-offer-id","unitPriceKrw":5650}

```

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js 프론트 프록시
    participant A as API 연결 대상
    B->>N: GET /api/members/pharmacy-offer-prices?offerIds=ID
    N->>N: 회원 쿠키와 판매 항목 ID 확인
    N->>A: GET /members/pharmacy-offer-prices + Bearer
    alt 모의 API의 스트림 응답
        A-->>N: 200 text/event-stream
        A-->>N: offer-price 이벤트
        N-->>B: 스트림 본문 전달
        B->>B: 단가와 총액 갱신
    else 현재 로컬 NestJS
        A-->>N: 404
        N-->>B: 404
    end
```

- Next.js는 NestJS 응답 헤더를 최대 8초 기다린 뒤, 성공한 스트림의 본문을 브라우저로 전달합니다. 연결된 스트림은 브라우저 요청 종료 신호를 따릅니다. 쿠키가 없으면 `401`, `offerIds`가 누락되면 `400`, 응답 형식이 다르면 `502`, 연결 실패는 `503`을 반환합니다. NestJS에서 보낸 오류 상태는 브라우저에 전달합니다.
- 로컬에 저장된 검색 결과를 볼 때는 현재 페이지의 각 카드에 표시된 판매 항목을 연결 하나로 구독합니다. 발주 정보를 확인할 때는 현재 선택한 판매 항목을 구독합니다. 화면을 벗어나거나 구독할 ID가 바뀌면 기존 연결을 닫습니다.
- 수신한 이벤트의 ID가 현재 구독 목록에 있고 단가 형식이 유효하면 화면 상태를 갱신합니다. 발주 정보 확인 화면에서 가격이 달라지면 새 단가와 총액을 보여주고 **변경 확인 후 발주**로 안내합니다. 최초 연결과 재연결 시에도 현재 단가를 같은 이벤트로 보내는 방식은 NestJS 연동 계약입니다.
- 공급처 재고를 다시 조회하는 동안 가격 이벤트를 받으면, 재고 응답을 반영할 때도 그 단가를 유지합니다.

**가격 불일치 대응** · SSE 안내를 받은 뒤에도 주문을 제출하는 사이에 단가가 바뀔 수 있습니다. 확정 판정은 [발주 등록](#post-orders)의 트랜잭션에서 합니다. 가격 불일치 응답을 받으면 프론트가 같은 화면에서 서버 단가로 갱신하고 사용자 확인을 기다립니다. 현재 제약사 판매가 변경 API는 PostgreSQL의 현재 단가를 갱신합니다. [판매가 변경 컨트롤러](../../backend/src/inventory/company-offer-prices/presentation/company-offer-prices.controller.ts) · [프론트 구성](../frontend.md#판매가-실시간-갱신)

## `POST /orders`

- **입력** 헤더에 UUID인 `Idempotency-Key`, 본문에 `itemId`, `quantity`(1~10,000 정수)를 넣습니다. `parentOrderId`와 `expectedUnitPriceKrw`는 선택값입니다. 판매가를 확인한 브라우저는 `expectedUnitPriceKrw`에 화면의 포장당 단가를 넣습니다. 미등록 단가는 필드를 생략하며, 서버 비교에서는 `null`로 봅니다.
- **처리·응답** 같은 요청 키를 잠그고 기존 주문부터 확인합니다. 주문 내용과 약국이 일치하면 기존 주문을 반환하고, 다르면 `409`입니다. 신규 요청은 판매 항목 행을 잠그고 판매 일시 중지와 현재 단가를 확인합니다. 서버 단가와 요청 단가가 다르면 주문 저장과 재고 차감 전에 `409`를 반환합니다. 재발주라면 약국의 실패 주문이며 품목이 같은지 확인한 후 재고를 판정합니다.
- **저장** 접수되면 공급처 재고를 차감하고 `inventory_changes`와 `orders`를 같은 트랜잭션으로 저장합니다. 단가가 등록된 접수 주문에는 `unitPriceKrw`와 `totalAmountKrw`가 주문 스냅샷에 남습니다. 재고가 부족하면 재고를 유지하고 실패 주문을 저장합니다. 두 경우 모두 `201`이며, 결과는 `status: ACCEPTED` 또는 `FAILED`로 구분합니다.

단가가 달라졌을 때의 `409` 응답 예시입니다.

```json
{
  "message": "판매가가 변경됐어요. 새 금액을 확인하고 다시 발주해 주세요.",
  "code": "OFFER_PRICE_CHANGED",
  "unitPriceKrw": 5650
}
```

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as API 호출자
    participant A as NestJS
    participant D as PostgreSQL
    B->>A: POST /orders + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 트랜잭션 시작과 요청 키 잠금
    alt 처리한 요청 키
        D-->>A: 저장된 주문과 요청 내용
        A-->>B: 201 기존 주문 또는 409 요청 내용 불일치
    else 신규 요청
        A->>D: 공급처 판매 항목 잠금과 현재 단가 확인
        alt 판매 일시 중지 또는 단가 불일치
            A-->>B: 409 업무 충돌
        else 단가 일치
            Note over A,D: 재발주인 경우 원주문의 소유자와 실패 상태 확인
            A->>D: 재고 판정과 주문 저장, 접수 시 재고 차감 및 이력 저장
            A-->>B: 201 접수 또는 재고 부족 결정
        end
    end
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    supplier_offers ||--o{ inventory_changes : "itemId"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
        integer unit_price_krw
    }
    inventory_changes {
        text id PK
        text itemId FK
        integer beforeStock
        integer afterStock
        text reason
    }
```

## `POST /members/pharmacy-orders`

- **브라우저 경로** `POST /api/members/pharmacy-orders`
- **처리·응답** Next.js가 쿠키를 Bearer로 바꾸고 본문과 `Idempotency-Key`를 전달합니다. NestJS는 [주문 등록](#post-orders)과 동일한 `OrdersUseCases.createOrder`를 호출합니다. 응답이 끊겼다면 같은 요청 키와 본문으로 처리 결과를 확인할 수 있습니다.
- **가격 재확인** `OFFER_PRICE_CHANGED`를 받으면 화면에 응답 단가와 총액을 반영합니다. 브라우저는 자동으로 재발주하지 않으며, 사용자가 **변경 확인 후 발주**를 눌렀을 때 확인한 단가와 새 요청 키로 제출합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/pharmacy-orders + 요청 키
    N->>A: POST /members/pharmacy-orders + 요청 키 + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 트랜잭션 시작과 요청 키 잠금
    alt 처리한 요청 키
        D-->>A: 저장된 주문과 요청 내용
        A-->>N: 201 기존 주문 또는 409 요청 내용 불일치
        N-->>B: 해당 응답 전달
    else 신규 요청
        A->>D: 공급처 판매 항목 잠금과 현재 단가 확인
        alt 판매 일시 중지 또는 단가 불일치
            A-->>N: 409 업무 충돌
            N-->>B: 409 상태와 응답 본문
        else 단가 일치
            Note over A,D: 재발주인 경우 원주문의 소유자와 실패 상태 확인
            A->>D: 재고 판정과 주문 저장, 접수 시 재고 차감 및 이력 저장
            A-->>N: 201 접수 또는 재고 부족 결정
            N-->>B: 생성된 주문 상세
        end
    end
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    supplier_offers ||--o{ inventory_changes : "itemId"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
        integer unit_price_krw
    }
    inventory_changes {
        text id PK
        text itemId FK
        integer beforeStock
        integer afterStock
        text reason
    }
```

## `POST /orders/:id/analysis`

- **브라우저 경로** `POST /api/members/pharmacy-order-analysis`에 `{ orderId }`를 보냅니다. Next.js가 NestJS의 URL에 주문 ID를 넣습니다. NestJS 직접 호출에는 본문이 필요 없습니다.
- **처리·응답** 본인 주문을 확인한 뒤 당시 주문 기록과 현재 판매 재고를 따로 조회합니다. 모델 설정이 있으면 제한된 조회 도구로 분석하고, 설정이 없으면 규칙 기반 설명을 만듭니다. `201` 응답에는 `mode`, 설명과 다음 행동, 조회 근거, 도구 호출 기록이 담깁니다.
- **오류·저장** 주문이 없거나 다른 약국의 주문이면 `404`, 모델 실패는 `503`입니다. 주문과 재고를 조회만 합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    participant E as OpenAI
    B->>N: POST /api/members/pharmacy-order-analysis
    N->>A: POST /orders/:id/analysis + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 본인 주문 확인
alt AI 모드
        A->>E: 제한된 조회 도구로 분석 요청
    E-->>A: 주문과 재고 조회 도구 호출
    A->>D: 주문 기록과 현재 재고 조회
    A->>E: 실제 조회 근거 전달
    E-->>A: 분석 설명
else 규칙 기반 모드
    A->>D: 주문 기록과 현재 재고 조회
    A->>A: 규칙으로 설명 생성
    end
    A-->>N: 201 설명과 조회 근거
    N-->>B: 분석 결과
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    drug_products {
        text item_code PK
        text item_name
        text main_ingredient
        text package_unit
        bigint pharmaceutical_company_id FK
    }
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
```

## `POST /members/pharmacy-cancel-order`

- **브라우저 경로** `POST /api/members/pharmacy-cancel-order`에 `{ orderId, reason }`을 보냅니다. 사유는 1~500자입니다.
- **처리·응답** 발주 약국의 주문을 잠급니다. 이미 신청했다면 기존 상태를 `200`으로 돌려줍니다. 접수됐고 도착 전인 주문에서 택배사 인계 전이면 `CANCELLED`, 인계 후면 `RETURN_REQUESTED`를 기록합니다.
- **저장** 취소 상태는 `orders.document.cancellation`에 저장합니다. 인계 전 결제된 발주는 토스 전액 취소를 확인한 뒤 결제를 `REFUNDED`로 기록하고, 포장 행·공급처 수량·변경 이력을 같은 DB 트랜잭션에서 복구합니다. 토스에서 먼저 전액 취소한 경우에도 이 API를 호출하면 취소를 확인해 반영합니다. 인계 후에는 회송을 요청합니다. 다른 약국 주문은 `404`, 취소할 수 없는 상태는 `409`, 토스 응답을 확인하지 못한 경우에는 `502`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant S as OrdersService
    participant R as PostgreSQL 저장소
    B->>N: POST /api/members/pharmacy-cancel-order
    N->>A: POST /members/pharmacy-cancel-order + Bearer
    A->>A: 세션 및 약국 확인
    A->>S: 약국 ID와 주문 ID 및 사유 전달
    S->>R: 트랜잭션 시작과 본인 주문 행 잠금
    R-->>S: 잠긴 주문 상태
    alt 택배사 인계 전
        S->>R: 공급처 재고 복구와 변경 이력 저장
        S->>R: CANCELLED 상태 저장
    else 택배사 인계 후
        S->>R: RETURN_REQUESTED 상태 저장
    end
    S-->>A: 갱신된 주문
    A-->>N: 200 갱신된 주문 또는 상태 충돌
    N-->>B: 취소 또는 회송 상태 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    supplier_offers ||--o{ inventory_changes : "itemId"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    inventory_changes {
        text id PK
        text itemId FK
        integer beforeStock
        integer afterStock
        text reason
    }
```

## `POST /members/pharmacy-receive-order`

- **브라우저 경로** `POST /api/members/pharmacy-receive-order`에 `{ orderId }`를 보냅니다.
- **처리·응답** 약국 소유 주문을 잠그고 접수·택배사 인계 여부와 취소 이력을 검사합니다. 첫 도착 확인은 `receivedAt`을 저장하고 주문 수량을 `pharmacy_inventory`에 더합니다. 성공은 `200` 주문 상세입니다. 재호출은 같은 주문을 반환하며 입고 수량이 다시 증가하지 않습니다.
- **오류** 본인 범위의 주문이 없으면 `404`, 인계되지 않았거나 취소를 신청한 주문은 `409`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/pharmacy-receive-order
    N->>A: POST /members/pharmacy-receive-order + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 본인 주문 잠금과 인계·취소·기존 입고 여부 확인
    opt 최초 도착 완료 처리
        A->>D: 약국 재고 증가와 도착 시각 저장
    end
    A-->>N: 200 주문 상세 또는 상태 충돌
    N-->>B: 도착 완료 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    products ||--o{ supplier_offers : "product_id"
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    pharmacy_inventory {
        uuid member_id PK, FK
        bigint product_id PK, FK
        integer stock
    }
```

## `GET /members/pharmacy-inventory`

- **브라우저 경로** `GET /api/members/pharmacy-inventory`, 필요하면 `?orderId=<UUID>`를 붙입니다.
- **처리·응답** 본인 약국의 재고를 품목과 조인합니다. `200` 응답의 `items`는 `{ productId, name, specification, stock }` 배열입니다. 주문 ID를 넘기면 해당 약국 소유 여부를 `ownsOrder`로 돌려줍니다. 현재 쿼리는 본인 소유 주문만 대상으로 하므로 소유자 없는 주문을 `orderWithoutOwner`로 따로 식별하지 않습니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/pharmacy-inventory
    N->>A: GET /members/pharmacy-inventory + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 로그인 약국의 재고와 판매 규격 조인
    opt 주문 ID 전달
        A->>D: 같은 약국 소유 주문 존재 여부 조회
    end
    A-->>N: 200 재고 목록과 주문 소유 여부
    N-->>B: 약국 재고
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    pharmacy_inventory {
        uuid member_id PK, FK
        bigint product_id PK, FK
        integer stock
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
```

## `POST /members/pharmacy-stock`

- **브라우저 경로** `POST /api/members/pharmacy-stock`에 `{ productId, expectedStock, stock }`을 보냅니다. `productId`는 양의 PostgreSQL bigint를 표현하는 문자열이고 수량은 0~2,147,483,647 정수입니다.
- **처리·응답** 약국과 품목의 현재 수량이 화면에서 읽은 `expectedStock`과 같을 때 새 수량으로 갱신합니다. `200`으로 `{ stock }`을 반환합니다. 대상 행이 없거나 수량이 바뀌었으면 `409`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/pharmacy-stock
    N->>A: POST /members/pharmacy-stock + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 약국·품목·예상 수량이 일치하는 행만 갱신
    A-->>N: 200 새 수량 또는 409 수량 충돌
    N-->>B: 수량 반영 결과
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    pharmacy_inventory {
        uuid member_id PK, FK
        bigint product_id PK, FK
        integer stock
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
```

## `GET /members/pharmacy-returns`

- **브라우저 경로** `GET /api/members/pharmacy-returns?orderId=<UUID>`
- **처리·응답** 약국이 소유한 주문에서 신청한 방문 수거 반품을 최신순으로 읽습니다. `200`으로 수량·사유·배송사·수거 일정·수거 완료 시각이 담긴 배열을 반환합니다. 요청할 수 있는 반품이 없으면 빈 배열입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/pharmacy-returns
    N->>A: GET /members/pharmacy-returns + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 본인 주문의 수거 반품을 최신순으로 조회
    D-->>A: 신청과 수거 일정 및 상태
    A-->>N: 200 목록 또는 빈 목록
    N-->>B: 반품 이력
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    orders ||--o{ order_returns : "order_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    order_returns {
        uuid id PK
        text order_id FK
        uuid request_key
        integer quantity
        text reason
        date pickup_date
        timestamptz picked_up_at
    }
```

## `POST /members/pharmacy-returns`

- **브라우저 경로** `POST /api/members/pharmacy-returns`에 `{ orderId, requestKey, quantity, reason }`을 보냅니다. 두 ID는 UUID, 수량은 1~10,000 정수, 사유는 1~500자입니다.
- **처리·응답** 본인 주문을 잠그고 도착 완료와 공급처 회사 연결을 확인합니다. 누적 반품 신청 수량이 주문 수량을 넘지 않으면 `order_returns`에 저장하고 `201`을 반환합니다. 같은 키와 같은 내용의 요청은 기존 신청을 반환하며, 같은 키에 내용이 바뀌면 `409`입니다.
- **재고** 신청 시점에는 약국 재고를 유지합니다. [공급처의 실제 수거 확인](suppliers.md#post-memberscompany-return-pickup)에서 차감합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/pharmacy-returns
    N->>A: POST /members/pharmacy-returns + Bearer
    A->>A: 세션 및 약국 확인
    A->>D: 본인 주문 잠금과 도착 완료 확인
    A->>D: 요청 키와 공급처 연결 및 누적 반품 수량 검증
    A->>D: 새 반품 신청 저장 또는 기존 신청 조회
    A-->>N: 201 반품 신청
    N-->>B: 방문 수거 반품 상태
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    orders ||--o{ order_returns : "order_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    order_returns {
        uuid id PK
        text order_id FK
        uuid request_key
        integer quantity
        text reason
        date pickup_date
        timestamptz picked_up_at
    }
```
