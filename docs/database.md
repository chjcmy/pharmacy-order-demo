# PostgreSQL 데이터베이스

`약국` DB는 의약품 **품목과 포장 규격**, **제약사**, **공급처**, **공급처별 판매 항목**을 구분해 같은 품목의 재고를 판매처마다 따로 관리합니다.

## NAS 실행 환경

- PostgreSQL 18.4는 NAS의 기존 `log-friends-timescaledb` 컨테이너에서 `192.168.0.112:5433`으로 서비스합니다. 백엔드 환경 변수로 `약국` 데이터베이스에 연결해 조회를 확인했습니다.
- Redis 8.10.3은 같은 NAS의 `pharmacy-redis` 컨테이너에서 `0.0.0.0:6379`에 바인딩합니다. ACL의 `choi` 계정으로 인증하고 AOF 데이터는 기존 `pharmacy-redis-data` Docker 볼륨에 저장합니다. 로컬 백엔드는 `REDIS_URL`을 통해 NAS 내부망 주소 `192.168.0.112:6379`로 연결합니다. NestJS에서 인증 후 `PING`과 `SET`·`GET`이 성공했고, 계정 정보 없이 보낸 `PING`은 `NOAUTH`를 반환했습니다.

### 가격 구독의 Redis 장애 대응 설계

- 단가 수정은 PostgreSQL에서 현재 단가와 변경 이력을 같은 트랜잭션으로 저장합니다. 커밋이 성공하면 Redis에 `offerId`별 최신 단가와 변경 시각을 갱신합니다.
- 단가 수정 API는 수정한 판매 품목 한 건의 `offerId`, `newPrice`, `changedAt`을 응답합니다. 제약사 화면은 `offerId`로 해당 행의 단가를 갱신하고, 전체 판매 품목은 목록 조회 API에서 읽습니다.
- Redis 가격 캐시는 **SSE 최초 연결과 재연결에 필요한 초기 단가 조회**에 사용합니다. NestJS는 구독 요청에 포함된 판매 품목만 조회합니다. 캐시 키가 없거나 Redis 조회가 실패하면 해당 품목을 PostgreSQL에서 조회해 전달합니다. 캐시 갱신이 실패한 품목은 이전 캐시 값이 남을 수 있으므로 최신 값이 확인될 때까지 PostgreSQL 값을 사용합니다.
- 단가가 바뀌면 가격 수정 서비스는 PostgreSQL에서 커밋된 수정 결과(`offerId`, 새 단가, 변경 시각)를 가격 변경 이벤트에 담습니다. Redis 갱신에 실패하면 서버에 기록하고, 해당 판매 품목을 이미 구독 중인 약국에는 커밋된 수정 결과를 SSE로 전달합니다. PostgreSQL 저장이 실패하면 가격 변경 이벤트를 보내지 않습니다.

기존 구독자에게 보내는 가격 변경 SSE는 구현했습니다. PostgreSQL과 Redis를 모의한 NestJS HTTP 테스트에서 구독 품목에 맞는 이벤트만 도착하고, Redis 갱신이 실패해도 이벤트가 전달되는 것을 확인했습니다. 가격 이력 쓰기와 최초 연결·재연결의 현재 단가 조회는 구현 예정입니다.

2026년 12월 4일 로컬 시연에서 진양제약의 로수바틴정20밀리그램 30정/병 단가를 4,800원에서 4,900원으로 변경했습니다. 제약사 단가 수정 API 응답과 목록 재조회에서 4,900원을 확인했고, Next.js를 거쳐 연결해 둔 별도 약국 SSE 구독에도 같은 단가가 도착했습니다. 사용자가 미리 열어 둔 약국 화면에서도 단가가 바뀌는 것을 확인했습니다.

```mermaid
flowchart TD
    A["제약사가 단가 수정 요청"] --> B{"PostgreSQL 단가·이력 커밋 성공?"}
    B -->|실패| C["수정 실패 응답 · SSE 발행 없음"]
    B -->|성공| D["커밋된 새 단가로 Redis 갱신 시도"]
    D --> E{"Redis 갱신 성공?"}
    E -->|실패| W["서버에 Redis 갱신 실패 기록"]
    E -->|성공| P["PostgreSQL 수정 결과로 가격 변경 이벤트 발행"]
    W --> P
    P --> H["해당 offerId의 기존 구독자에게 SSE 전송"]

    I["약국이 SSE 최초 연결 또는 재연결"] --> J{"Redis에서 신뢰할 수 있는 최신 단가를 읽었나?"}
    J -->|예| K["Redis 단가 사용"]
    J -->|조회 실패·캐시 없음·갱신 실패| L["PostgreSQL에서 해당 offerId의 현재 단가 조회"]
    K --> M["요청한 연결에 현재 단가 SSE 전송"]
    L --> M
```

## ERD

발주 디버깅 PostgreSQL의 테이블과 외래 키입니다. 판매 품목 사진은 마이그레이션 019가 적용된 구조를 표시합니다. 선은 DB 외래 키이며, PK는 기본 키, FK는 외래 키, UK는 고유 제약입니다. [ERD 이미지](erd.svg)

공급처별 단가, 주문 당시 가격, 재고 변경 이력을 빠르게 볼 수 있습니다. [발주 상세 ERD](diagrams/onyu-order-erd.svg) · [발주 트랜잭션](diagrams/onyu-order-transaction.svg) · [품목 탐색과 관리자 수요 집계](diagrams/onyu-catalog-demand.svg)

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    members o|--o{ orders : "pharmacy_member_id"
    orders ||--o{ order_returns : "order_id"
    supplier_offers ||--o{ inventory_changes : "itemId"
    supplier_offers ||--o| supplier_offer_photos : "offer_id"
    members ||--o{ member_sessions : "member_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"
    drug_products ||--o{ pharmacy_product_registration_requests : "item_code"
    members ||--o{ pharmacy_product_registration_requests : "pharmacy_member_id"
    drug_products ||--o{ pharmacy_product_interest : "item_code"
    members ||--o{ pharmacy_product_interest : "pharmacy_member_id"

    data_imports["가져오기 기록 · data_imports"] {
        text name PK
    }

    drug_products["허가 품목 · drug_products"] {
        text item_code PK
        text item_name
        text company_name
        text drug_category
        text package_unit
        text main_ingredient
        text storage_method
        text appearance
        date permit_date
        bigint pharmaceutical_company_id FK
    }

    pharmacy_product_registration_requests["품목 등록 요청 · pharmacy_product_registration_requests"] {
        uuid id PK
        text item_code FK
        uuid pharmacy_member_id FK
        timestamp_with_time_zone requested_at
    }

    pharmacy_product_interest["품목 관심 기록 · pharmacy_product_interest"] {
        text item_code PK, FK
        uuid pharmacy_member_id PK, FK
        date selected_on PK
        timestamp_with_time_zone first_selected_at
    }

    inventory_changes["재고 변경 · inventory_changes"] {
        text id PK
        text itemId FK
        integer beforeStock
        integer afterStock
        text reason
        text at
    }

    member_sessions["로그인 세션 · member_sessions"] {
        text token_hash PK
        uuid member_id FK
        timestamp_with_time_zone expires_at
    }

    members["회원 · members"] {
        uuid id PK
        text email UK
        text pharmacy_name
        text password_hash
        timestamp_with_time_zone created_at
        text pharmacy_address
        double_precision pharmacy_latitude
        double_precision pharmacy_longitude
        bigint pharmaceutical_company_id FK
        boolean is_admin
        text business_document_key UK
    }

    orders["주문 · orders"] {
        text id PK
        text requestKey UK
        text fingerprint
        jsonb document
        bigint sequence
        text offer_id FK
        uuid pharmacy_member_id FK
        integer unit_price_krw "주문 당시 단가 · 생성 열"
        bigint total_amount_krw "확정 발주 금액 · 생성 열"
    }

    order_returns["반품 신청 · order_returns"] {
        uuid id PK
        text order_id FK
        uuid request_key
        integer quantity
        text reason
        timestamp_with_time_zone requested_at
        text carrier
        date pickup_date
        text pickup_reference
        timestamp_with_time_zone picked_up_at
    }

    pharmaceutical_companies["제약사 · pharmaceutical_companies"] {
        bigint id PK
        text name UK
    }

    pharmacy_inventory["약국 재고 · pharmacy_inventory"] {
        uuid member_id PK, FK
        bigint product_id PK, FK
        integer stock
    }

    products["판매 규격 · products"] {
        bigint id PK
        text name UK
        text specification UK
        text drug_item_code FK
    }

    typeorm_migrations["마이그레이션 기록 · typeorm_migrations"] {
        int id PK
        bigint timestamp
        varchar name
    }

    supplier_offers["판매 항목 · supplier_offers"] {
        text id PK
        bigint product_id FK, UK
        bigint supplier_id FK, UK
        integer stock
        text updated_at
        boolean sales_paused
        integer unit_price_krw "현재 포장당 판매가"
    }

    suppliers["공급처 · suppliers"] {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
    supplier_offer_photos["판매 품목 사진 · supplier_offer_photos"] {
        text offer_id PK, FK
        uuid version
        text content_type
        bytea contents
        text object_key UK
    }
```

## 테이블과 제약

| 소유 모듈 | 테이블 | 용도와 제약 |
| --- | --- | --- |
| `catalog` | `products` | 품목과 포장 규격. `(name, specification)` 조합은 유일합니다. 식약처 품목이 있으면 `drug_item_code`로 연결합니다. |
| `catalog` | `drug_products` | 식약처 의약품 허가정보. 식약처 품목기준코드 `item_code`를 기본키로 사용합니다. |
| `catalog` | `pharmacy_product_registration_requests` | 약국이 명시적으로 보낸 품목 등록 요청을 저장합니다. 약국 계정과 식약처 허가 품목을 외래 키로 연결하고 요청 시각을 기록합니다. |
| `catalog` | `pharmacy_product_interest` | 약국이 처음 선택한 품목과 시각을 기록합니다. 같은 약국·품목은 한국 시간 기준 하루에 한 행으로 저장합니다. |
| `catalog` | `pharmaceutical_companies` | 식약처 품목 허가 업체 목록. 업체명 앞뒤 공백을 제거한 이름을 기준으로 중복을 막습니다. |
| `catalog` | `suppliers` | 발주를 받는 공급처. 직거래 제약사는 `pharmaceutical_company_id`로 연결할 수 있습니다. |
| `inventory` | `supplier_offers` | 공급처별 보유 재고와 일시 품절 상태. `(product_id, supplier_id)` 조합은 유일하고 `stock >= 0`을 강제합니다. `sales_paused`의 기본값은 `false`입니다. |
| `inventory` | `inventory_changes` | 재고 변경 전후 수량·사유·시각. `itemId`는 판매 항목 ID입니다. 주문 차감은 `ORDER:<주문 ID>`, 제약사 입고는 `COMPANY_STOCK_ADDED`로 기록합니다. |
| `inventory` | `supplier_offer_photos` | 판매 품목별 S3 객체 키와 사진 정보. 이전 전 사진은 같은 테이블에 바이너리로 남아 조회할 수 있습니다. |
| `orders` | `orders` | 판매 항목 FK와 주문 스냅샷. `requestKey`로 중복 발주를 막고, `sequence`로 최근 주문을 조회합니다. |
| `orders` | `pharmacy_inventory` | 약국 회원과 품목 포장 규격의 조합별 수량. 수량은 0 이상이며 주문의 도착 처리와 함께 증가합니다. |
| `members` | `members`, `member_sessions` | 회원과 로그인 세션. 비밀번호와 세션 토큰의 해시를 저장하며 회원 삭제 시 해당 세션도 삭제됩니다. `business_document_key`에는 가입 시 첨부한 NAS PDF의 객체 키를 저장하며 첨부가 없으면 `NULL`입니다. |
| 공통·이전 도구 | `typeorm_migrations`, `data_imports`, `inventory_legacy` | 마이그레이션 적용 기록, SQLite 가져오기 완료 기록, 이전 PostgreSQL 재고 원본입니다. `inventory_legacy`에는 이전 방식의 재고 원본을 보관합니다. |

`orders.document`는 주문 수량, 품목명, 당시 공급처명, 판정 당시 재고, 처리 상태와 이벤트를 저장합니다. 재발주의 `parentOrderId` 및 출고·도착 시각(`shippedAt`, `receivedAt`)도 이 JSON에 들어갑니다. 로그인한 약국의 주문 소유자는 `orders.pharmacy_member_id` FK로 연결합니다.

도착 전 취소를 신청하면 같은 JSON에 `cancellation`을 추가합니다. 상태, 취소 사유, 신청 시각, 회송 접수 시각과 마지막 변경 시각을 저장하며, 기존 주문에는 이 항목이 없어도 됩니다. 택배사 인계 전 취소로 공급처 재고를 복구할 때는 `inventory_changes`에 `ORDER_CANCEL:<주문 ID>`를 남깁니다.

식약처 허가 품목을 저장할 때 허가 업체도 함께 저장하고 품목에 연결합니다. 직거래 발주를 받으려면 제약사를 공급처에 연결하고, 해당 품목의 판매 항목과 재고를 등록합니다.

## 후속 작업 · 실제 공급처 판매 품목 등록

- [ ] 대상 의약품을 실제로 판매하는 공급처 한 곳을 확인하고 등록합니다.
- [ ] 해당 식약처 허가 품목에 공급처의 판매 포장 단위와 발주 가능 재고를 연결합니다.
- [ ] 새 발주 화면에서 해당 의약품을 검색한 뒤 공급처 판매 항목과 재고가 표시되는지 확인합니다.

제약사는 로그인 후 **판매 품목 등록** 메뉴에서 자사 허가 품목의 포장 단위와 초기 재고를 등록합니다. 화면은 `POST /members/company-offers`를 호출합니다.

## 공급처 비교 JOIN

```mermaid
flowchart LR
    O["orders"] -->|"offer_id"| A["원주문 supplier_offers"]
    A -->|"같은 product_id"| B["후보 supplier_offers"]
    B -->|"product_id"| P["products"]
    B -->|"supplier_id"| S["suppliers"]
```

`GET /orders/:id/supplier-offers`는 같은 품목·포장 규격의 판매 항목을 조회합니다. 각 항목에 원주문 판매 항목인지(`isOriginalOffer`), 조회한 현재 재고로 원주문 수량을 충족하는지(`canFulfill`)를 반환합니다. 재발주 시 선택한 판매 항목을 잠그고 재고를 다시 판정합니다. 성공하면 재고 차감, 재고 변경 기록, 주문 저장을 한 트랜잭션에서 처리합니다.

## 마이그레이션

서버는 [TypeORM DataSource](../backend/src/database/data-source.ts)에 등록된 마이그레이션을 적용합니다. DB만 갱신하려면 백엔드 폴더에서 `npm run db:migrate`를 실행합니다.

나스의 `onyu_pharmacy_typeorm` DB에는 [TypeORM 초기 마이그레이션](../backend/src/database/migrations/initial-pharmacy-schema.ts)으로 스키마를 만든 뒤 `onyu_pharmacy`의 앱 데이터와 ID 시퀀스를 옮겼습니다. TypeORM은 새 DB의 `typeorm_migrations`에 적용 이력을 기록합니다. [초기 스키마 목록](../backend/src/database/migrations/initial-schema.ts)에서 테이블별 정의 파일을 찾을 수 있습니다.

## 약국 위치 좌표

`members`는 약국의 위도·경도를 저장합니다. 두 값은 모두 `NULL`이거나 모두 유효 범위의 값이어야 하며, 좌표가 있는 회원은 약국명이 있어야 합니다. 기존 회원은 두 값이 `NULL`인 상태로 유지됩니다. 신규 가입 시 검색 좌표를 저장하거나 주소를 변환하며, 변환에 실패하면 두 값을 `NULL`로 저장합니다.
