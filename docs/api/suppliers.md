# 공급처 업무 API

모든 요청에 공급처 계정 세션이 필요합니다. 서버는 세션의 제약사 ID로 판매 항목·주문·반품을 제한합니다. 아래 경로는 Next.js에서 앞에 `/api`를 붙여 호출합니다.

[API 목차](README.md) · [판매 품목 컨트롤러](../../backend/src/inventory/company-offers/presentation/company-offers.controller.ts) · [가격 컨트롤러](../../backend/src/inventory/company-offer-prices/presentation/company-offer-prices.controller.ts) · [재고·판매 상태 컨트롤러](../../backend/src/inventory/company-offer-stock/presentation/company-offer-stock.controller.ts) · [주문 상태 처리](../../backend/src/orders/order-lifecycle/presentation/order-lifecycle.controller.ts) · [반품](../../backend/src/orders/order-returns/presentation/order-returns.controller.ts) · [판매 재고 저장소](../../backend/src/inventory/company-offer-stock/persistence/company-offer-stock.repository.ts) · [주문 저장소](../../backend/src/orders/persistence/postgres-order.repository.ts)

## `GET /members/company-products`

- **처리·응답** 로그인한 회사에 연결된 `drug_products`를 조회합니다. 등록 가능한 허가 품목의 `{ itemCode, itemName, packageUnits }` 배열을 `200`으로 반환합니다. `packageUnits`는 식약처 포장단위 문구를 등록 화면에서 선택할 값으로 나눈 배열입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/company-products
    N->>A: GET /members/company-products + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 로그인한 회사의 허가 품목 조회
    A->>A: 의약품 포장 단위를 선택 목록으로 변환
    A-->>N: 200 회사 허가 품목
    N-->>B: 등록 후보 목록
```

**관련 테이블 ERD**

```mermaid
erDiagram
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    drug_products {
        text item_code PK
        text item_name
        text main_ingredient
        text package_unit
        bigint pharmaceutical_company_id FK
    }
```

## `GET /members/company-offers`

- **처리·응답** 로그인한 회사의 `supplier_offers`를 품목·공급처·허가정보와 조인합니다. 판매 규격, 재고, 수정 시각 등이 들어 있는 배열을 `200`으로 반환합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/company-offers
    N->>A: GET /members/company-offers + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사 판매 항목과 공급처 및 허가 품목 조인
    A-->>N: 200 규격과 보유 재고
    N-->>B: 회사 판매 목록
```

**관련 테이블 ERD**

```mermaid
erDiagram
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    drug_products {
        text item_code PK
        text item_name
        text main_ingredient
        text package_unit
        bigint pharmaceutical_company_id FK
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
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
```

## `POST /members/company-offers`

- **입력** `{ itemCode, specification, stock, unitPriceKrw }`를 보냅니다. 품목코드는 9자리 숫자 문자열이고, 포장 규격은 해당 품목의 식약처 포장 단위 중 하나여야 합니다. 재고는 0~2,147,483,647 정수이며, 포장당 단가는 1~2,147,483,647원 정수로 필수입니다.
- **처리·응답** 허가 품목이 회사에 소속되어 있는지 확인하고 `suppliers`, `products`, `supplier_offers`를 한 트랜잭션에서 기록합니다. 새 판매 항목은 초기 재고와 단가를 함께 저장합니다. 이미 같은 공급처·제품·규격의 판매 항목이 있으면 기존 재고와 단가를 유지합니다. `201`로 `{ created, items }`를 반환합니다.
- **오류** 다른 회사 품목 또는 없는 품목은 `404`, 잘못된 포장 단위는 `400`, 이름·규격과 품목코드 연결이 충돌하면 `409`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/company-offers
    N->>A: POST /members/company-offers + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사의 허가 품목과 포장 단위 확인
    A->>D: 공급처와 제품 연결 후 판매 항목 등록을 시도
    Note over A,D: 등록된 항목의 기존 재고와 단가 유지
    A->>D: 현재 회사 판매 목록 재조회
    A-->>N: 201 등록 여부 및 목록
    N-->>B: 판매 품목 화면 갱신
```

**관련 테이블 ERD**

```mermaid
erDiagram
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    drug_products {
        text item_code PK
        text item_name
        text main_ingredient
        text package_unit
        bigint pharmaceutical_company_id FK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
```

## `POST /members/company-offer-price`

- **입력** 판매 품목 ID `offerId`와 포장당 단가 `unitPriceKrw`를 보냅니다.
- **응답** 수정한 품목의 `{ offerId, newPrice, changedAt }`를 `200`으로 반환합니다. `changedAt`은 ISO 8601 문자열 또는 `null`입니다. 제약사 화면은 `offerId`가 일치하는 행의 단가를 갱신합니다.

## `GET /members/company-orders`

- **처리·응답** 판매 항목을 통해 로그인한 회사로 접수된 주문을 조회합니다. 접수 당시 결과가 `ACCEPTED`인 주문의 스냅샷과 포장 규격을 `200`으로 반환합니다. 이후 취소·회송 상태도 스냅샷에 함께 포함됩니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/company-orders
    N->>A: GET /members/company-orders + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사 판매 항목을 통해 접수 주문 조회
    D-->>A: 주문 스냅샷과 포장 규격
    A-->>N: 200 받은 발주 목록
    N-->>B: 상태별 목록
```

**관련 테이블 ERD**

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
```

## `POST /members/company-offer-availability`

- **브라우저 경로** `POST /api/members/company-offer-availability`에 `{ offerId, salesPaused }`를 보냅니다. `true`는 일시 품절이고 `false`는 판매 재개입니다.
- **응답** 제약사의 판매 품목 목록입니다. `salesPaused`는 제약사가 설정한 판매 중지 상태이고, `stock`은 보유 재고입니다. 재고가 0이면 판매를 재개해도 품절 상태로 표시합니다.
- **경합 처리** 상태 변경은 발주가 잠그는 동일한 판매 품목 행을 갱신합니다. 발주가 잠금을 얻은 시점에 일시 품절이면 `409`를 반환합니다.

```mermaid
sequenceDiagram
    participant C as 제약사 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    C->>N: 일시 품절 처리 또는 판매 재개
    N->>A: POST /members/company-offer-availability
    A->>D: 세션으로 제약사 확인
    A->>D: 해당 제약사의 판매 품목 상태 갱신
    A->>D: 제약사 판매 품목 목록 조회
    A-->>N: 갱신된 목록
    N-->>C: 판매 상태 표시
```

```mermaid
erDiagram
    MEMBERS ||--o{ MEMBER_SESSIONS : authenticates
    PHARMACEUTICAL_COMPANIES o|--o{ MEMBERS : assigns
    PHARMACEUTICAL_COMPANIES o|--o| SUPPLIERS : operates
    SUPPLIERS ||--o{ SUPPLIER_OFFERS : sells
    SUPPLIER_OFFERS {
        text id PK
        bigint supplier_id FK
        integer stock
        boolean sales_paused
    }
```

## `POST /members/company-offer-stock`

- **브라우저 경로** `POST /api/members/company-offer-stock`에 `{ offerId, expectedStock, quantity }`를 보냅니다. `expectedStock`은 화면의 보유 수량이며 `quantity`는 추가할 양의 정수입니다.
- **응답** 재고가 반영된 제약사 판매 품목 목록입니다. 같은 품목 행에 잠금을 걸고 현재 재고가 `expectedStock`과 같을 때만 재고와 이력을 저장합니다. 재고가 바뀌었으면 `409`를 반환합니다.

```mermaid
sequenceDiagram
    participant C as 제약사 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    C->>N: 보유 재고와 입고 수량 제출
    N->>A: POST /members/company-offer-stock
    A->>D: 제약사 소유 품목 행 잠금
    alt 현재 재고가 화면과 일치
        A->>D: 재고 합산과 변경 이력을 같은 트랜잭션에 저장
        A-->>N: 갱신된 판매 품목 목록
    else 현재 재고가 화면과 다름
        A-->>N: 409 재고 변경
    end
    N-->>C: 결과 표시
```

```mermaid
erDiagram
    PHARMACEUTICAL_COMPANIES o|--o| SUPPLIERS : operates
    SUPPLIERS ||--o{ SUPPLIER_OFFERS : sells
    SUPPLIER_OFFERS ||--o{ INVENTORY_CHANGES : records
    SUPPLIER_OFFERS {
        text id PK
        bigint supplier_id FK
        integer stock
    }
```

## `POST /members/company-offer-photo`

브라우저는 `POST /api/members/company-offer-photo`로 `offerId`와 `photo`를 multipart로 보냅니다. 제약사가 소유한 판매 품목의 JPG, PNG, WebP 사진을 비공개 S3에 저장한 뒤 PostgreSQL에 객체 키를 저장합니다. 2MB 제한을 적용하며 교체하면 새 `photoVersion`을 생성합니다.

```mermaid
sequenceDiagram
    participant C as 제약사 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    participant S as Amazon S3
    C->>N: 판매 품목 ID와 이미지 파일
    N->>A: 세션 토큰과 multipart 전달
    A->>A: 파일 형식과 용량 확인
    A->>D: 제약사 소유 품목 확인
    A->>S: 이미지 업로드
    A->>D: 사진 객체 키 등록 또는 교체
    A-->>C: 사진 버전이 포함된 품목 목록
```

```mermaid
erDiagram
    MEMBERS ||--o{ MEMBER_SESSIONS : authenticates
    PHARMACEUTICAL_COMPANIES o|--o{ MEMBERS : assigns
    PHARMACEUTICAL_COMPANIES o|--o| SUPPLIERS : operates
    SUPPLIERS ||--o{ SUPPLIER_OFFERS : sells
    SUPPLIER_OFFERS ||--o| SUPPLIER_OFFER_PHOTOS : has
```

## `GET /inventory/offers/:id/photo`

브라우저는 `GET /api/inventory/offers/:id/photo`로 등록된 사진을 조회합니다. NestJS는 이미지의 실제 MIME 유형을 응답에 지정하며, 등록된 사진이 없으면 `404`를 반환합니다.

```mermaid
sequenceDiagram
    participant B as 제약사 또는 약국 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: 판매 품목 사진 조회
    N->>A: GET /inventory/offers/:id/photo
    participant S as Amazon S3
    A->>D: 품목 ID로 객체 키 또는 이전 사진 조회
    A->>S: 객체 키가 있으면 사진 조회
    A-->>B: 이미지 또는 404
```

```mermaid
erDiagram
    SUPPLIER_OFFERS ||--o| SUPPLIER_OFFER_PHOTOS : has
    SUPPLIER_OFFER_PHOTOS {
        text offer_id PK, FK
        uuid version
        text content_type
        bytea contents
        text object_key UK
    }
```

## `POST /members/company-ship-order`

- **입력** `{ orderId }`를 보냅니다. 주문 ID는 UUID입니다.
- **처리·응답** 해당 회사에 접수된 주문을 잠그고 실제 택배사 인계 시각을 `shippedAt`으로 저장합니다. `201`로 `{ shippedAt }`을 반환합니다. 이미 인계되었고 취소 이력이 없으면 기존 인계 시각을 반환합니다.
- **오류** 다른 회사 주문은 `404`, 취소를 신청한 주문은 `409`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant S as OrdersService
    participant R as PostgreSQL 저장소
    B->>N: POST /api/members/company-ship-order
    N->>A: POST /members/company-ship-order + Bearer
    A->>A: 세션 및 공급처 확인
    A->>S: 회사 ID와 주문 ID 전달
    S->>R: 트랜잭션 시작과 회사 주문 행 잠금
    R-->>S: 잠긴 주문 상태
    S->>S: 취소 여부와 기존 인계 시각 검사
    S->>R: 최초 인계 시 shippedAt 기록
    S-->>A: 인계 시각
    A-->>N: 201 인계 시각 또는 상태 충돌
    N-->>B: 택배사 인계 상태 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
```

## `POST /members/company-cancel-order`

- **브라우저 경로** `POST /api/members/company-cancel-order`에 `{ orderId, reason }`을 보냅니다. 사유는 공백을 제외하고 1~500자입니다.
- **상태 변경** 해당 제약사의 접수 주문을 잠근 뒤 출고 대기 상태이면 취소합니다. 취소 사유와 `requestedBy: "COMPANY"`를 저장하고 공급처 재고를 복구합니다. 이미 취소된 주문을 다시 요청하면 기존 결과를 반환합니다. 출고된 주문은 `409`를 반환합니다.
- **응답** 취소 결과가 포함된 주문 상세입니다. 약국도 주문 상세에서 이 사유를 조회합니다.

```mermaid
sequenceDiagram
    participant C as 제약사 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    C->>N: 발주 취소 확정과 사유 제출
    N->>A: POST /members/company-cancel-order + Bearer
    A->>D: 제약사 세션과 공급처 소유권 확인 후 주문 잠금
    alt 출고 대기
        A->>D: 같은 트랜잭션에서 판매 재고 복구와 취소 사유 저장
        A-->>C: 200 주문 상세
    else 이미 출고
        A-->>C: 409 상태 충돌
    end
```

```mermaid
erDiagram
    MEMBERS ||--o{ MEMBER_SESSIONS : authenticates
    PHARMACEUTICAL_COMPANIES o|--o{ MEMBERS : assigns
    PHARMACEUTICAL_COMPANIES o|--o| SUPPLIERS : operates
    SUPPLIERS ||--o{ SUPPLIER_OFFERS : sells
    SUPPLIER_OFFERS o|--o{ ORDERS : ordered_as
    SUPPLIER_OFFERS ||--o{ INVENTORY_CHANGES : records
    ORDERS {
        text id PK
        text offer_id FK
        jsonb document
    }
```

## `POST /members/company-return-shipment`

- **입력** `{ orderId, action }`을 보냅니다. `dispatch`는 택배사 회송 접수 기록, `receive`는 공급처의 회송 상품 도착 기록입니다.
- **처리·응답** 로그인한 공급처의 주문을 잠근 뒤 `RETURN_REQUESTED → RETURNING → REFUND_PENDING` 순으로 바꾸고 `200`으로 주문 상세를 반환합니다. 같은 회송 처리를 다시 보내면 기존 결과를 반환합니다. 앞 단계가 빠졌거나 회송 요청이 없는 건은 `409`입니다.
- **저장 범위** 회송 상태와 시각은 `orders.document.cancellation`에 저장합니다. 택배사 접수와 도착을 공급처가 확인해서 입력합니다. 결제 환불과 판매 재고 복구는 이 API에서 실행하지 않습니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant S as OrdersService
    participant R as PostgreSQL 저장소
    B->>N: POST /api/members/company-return-shipment
    N->>A: POST /members/company-return-shipment + Bearer
    A->>A: 세션 및 공급처 확인
    A->>S: 회사 ID, 주문 ID와 회송 작업 전달
    S->>R: 트랜잭션 시작과 회사 주문 행 잠금
    R-->>S: 잠긴 주문 상태
    S->>S: 기존 회송 상태와 요청 순서 검사
    alt dispatch 요청
        S->>R: 택배사 회송 접수 시각과 RETURNING 저장
    else receive 요청
        S->>R: 회송 중이면 REFUND_PENDING 저장
    end
    S-->>A: 갱신된 주문
    A-->>N: 200 주문 상세 또는 상태 충돌
    N-->>B: 회송·환불 상태 갱신
```

**관련 테이블 ERD**

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
```

## `GET /members/company-returns`

- **처리·응답** 로그인한 회사의 방문 수거 반품을 `order_returns`에서 읽습니다. `200` 응답은 신청 수량·사유·수거 상태와 품목명·규격·약국명·주소를 포함합니다. 수거 전 요청이 먼저 나옵니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/company-returns
    N->>A: GET /members/company-returns + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사 반품과 원주문·약국·포장 규격 조인
    A-->>N: 200 반품 목록과 약국 주소
    N-->>B: 미수거 반품을 상단에 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    orders ||--o{ order_returns : "order_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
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
    products {
        bigint id PK
        text name
        text specification
        text drug_item_code FK
    }
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
```

## `POST /members/company-returns`

- **입력** `{ returnId, carrier, pickupDate, pickupReference? }`를 보냅니다. `returnId`는 UUID, `pickupDate`는 `YYYY-MM-DD`입니다.
- **처리·응답** 회사에 속한 수거 전 반품에 배송사, 예정일, 선택적 예약 번호를 저장하고 `200`으로 반품 객체를 반환합니다. 접수나 일정 변경이 불가능한 요청은 `404`입니다. 일정은 공급처가 입력합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/company-returns
    N->>A: POST /members/company-returns + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사 반품 중 수거 전 요청의 일정 갱신
    A-->>N: 200 배송사와 일정 또는 404
    N-->>B: 방문 수거 일정 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    orders ||--o{ order_returns : "order_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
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

## `POST /members/company-return-pickup`

- **입력** `{ returnId }`를 보냅니다.
- **처리·응답** 회사에 속한 반품 행을 잠그고 배송사 일정이 등록된 건인지 검사합니다. 최초 수거 확인 시 약국 재고를 신청 수량만큼 차감하고 `pickedUpAt`을 저장합니다. 같은 요청이 다시 와도 재고를 두 번 차감하지 않습니다. `200`으로 반품 객체를 반환합니다.
- **오류** 권한 범위에 반품이 없으면 `404`, 일정이 없거나 약국 재고가 부족하면 `409`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/company-return-pickup
    N->>A: POST /members/company-return-pickup + Bearer
    A->>A: 세션 및 공급처 확인
    A->>D: 회사 반품 행 잠금 및 일정 확인
    opt 첫 수거 확인
        A->>D: 충분한 약국 재고를 차감하고 수거 처리 시각 저장
    end
    A-->>N: 200 반품 객체 또는 409 재고 충돌
    N-->>B: 수거 완료 표시
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ orders : "offer_id"
    orders ||--o{ order_returns : "order_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    suppliers {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offers {
        text id PK
        bigint product_id FK
        bigint supplier_id FK
        integer stock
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
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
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
