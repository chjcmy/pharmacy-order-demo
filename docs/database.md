# PostgreSQL 데이터베이스

`약국` DB는 의약품 **품목과 포장 규격**, **제약사**, **공급처**, **공급처별 판매 항목**을 구분해 같은 품목의 재고를 판매처마다 따로 관리합니다.

## ERD

2026-11-19에 실제 PostgreSQL 스키마에서 확인한 테이블 13개와 외래 키 관계 12개입니다. 선은 DB 외래 키이며, PK는 기본 키, FK는 외래 키, UK는 고유 제약입니다.

```mermaid
erDiagram
    supplier_offers ||--o{ orders : "offer_id"
    members o|--o{ orders : "pharmacy_member_id"
    supplier_offers ||--o{ inventory_changes : "itemId"
    members ||--o{ member_sessions : "member_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    products ||--o| supplier_offers : "product_id"
    suppliers ||--o| supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    members ||--o{ pharmacy_inventory : "member_id"
    products ||--o{ pharmacy_inventory : "product_id"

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

    inventory_changes["재고 변경 · inventory_changes"] {
        text id PK
        text itemId FK
        integer beforeStock
        integer afterStock
        text reason
        text at
    }

    inventory_legacy["이전 재고 · inventory_legacy"] {
        text id PK
        text name
        text specification
        text supplier
        integer stock
        text updatedAt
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

    schema_migrations["마이그레이션 기록 · schema_migrations"] {
        text id PK
        timestamp_with_time_zone applied_at
    }

    supplier_offers["판매 항목 · supplier_offers"] {
        text id PK
        bigint product_id FK, UK
        bigint supplier_id FK, UK
        integer stock
        text updated_at
    }

    suppliers["공급처 · suppliers"] {
        bigint id PK
        text name UK
        bigint pharmaceutical_company_id FK, UK
    }
```

## 테이블과 제약

| 소유 모듈 | 테이블 | 용도와 제약 |
| --- | --- | --- |
| `catalog` | `products` | 품목과 포장 규격. `(name, specification)` 조합은 유일합니다. 식약처 품목이 있으면 `drug_item_code`로 연결합니다. |
| `catalog` | `drug_products` | 식약처 의약품 허가정보. 식약처 품목기준코드 `item_code`를 기본키로 사용합니다. |
| `catalog` | `pharmaceutical_companies` | 식약처 품목 허가 업체 목록. 업체명 앞뒤 공백을 제거한 이름을 기준으로 중복을 막습니다. |
| `catalog` | `suppliers` | 발주를 받는 공급처. 직거래 제약사는 `pharmaceutical_company_id`로 연결할 수 있습니다. |
| `inventory` | `supplier_offers` | 공급처별 현재 발주 가능 재고. `(product_id, supplier_id)` 조합은 유일하고 `stock >= 0`을 강제합니다. |
| `inventory` | `inventory_changes` | 재고 변경 전후 수량·사유·시각. `itemId`는 판매 항목 ID이며, 주문 차감 사유는 `ORDER:<주문 ID>`로 기록합니다. |
| `orders` | `orders` | 판매 항목 FK와 주문 스냅샷. `requestKey`로 중복 발주를 막고, `sequence`로 최근 주문을 조회합니다. |
| `orders` | `pharmacy_inventory` | 약국 회원과 품목 포장 규격의 조합별 수량. 수량은 0 이상이며 주문의 도착 처리와 함께 증가합니다. |
| `members` | `members`, `member_sessions` | 회원과 로그인 세션. 비밀번호와 세션 토큰의 해시를 저장하며 회원 삭제 시 해당 세션도 삭제됩니다. `business_document_key`에는 가입 시 첨부한 NAS PDF의 객체 키를 저장하며 첨부가 없으면 `NULL`입니다. |
| 공통·이전 도구 | `schema_migrations`, `data_imports`, `inventory_legacy` | 마이그레이션 적용 기록, SQLite 가져오기 완료 기록, 이전 PostgreSQL 재고 원본입니다. `inventory_legacy`는 기존 DB를 이전한 경우에만 존재합니다. |

`orders.document`는 주문 수량, 품목명, 당시 공급처명, 판정 당시 재고, 처리 상태와 이벤트를 저장합니다. 재발주의 `parentOrderId` 및 출고·도착 시각(`shippedAt`, `receivedAt`)도 이 JSON에 들어갑니다. 로그인한 약국의 주문 소유자는 `orders.pharmacy_member_id` FK로 연결합니다.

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

서버 시작 시 [app-migrations.ts](../backend/src/app-migrations.ts)의 순서대로 적용합니다. 모듈별 SQL은 각 모듈의 `infrastructure/migrations/`에 있습니다. DB만 갱신하려면 백엔드 폴더에서 `npm run db:migrate`를 실행합니다.

- [카탈로그](../backend/src/catalog/infrastructure/migrations/001-catalog.ts) → [판매 항목·재고](../backend/src/inventory/infrastructure/migrations/002-supplier-offers.ts) → [주문](../backend/src/orders/infrastructure/migrations/003-orders.ts)
- [회원·세션](../backend/src/members/infrastructure/migrations/004-members.ts) → [가져오기 이력](../backend/src/scripts/import-migration.ts)
- [제약사·공급처 연결](../backend/src/catalog/infrastructure/migrations/009-pharmaceutical-companies.ts)
- [가입 서류 객체 키](../backend/src/members/infrastructure/migrations/013-member-business-document.ts)
- [주문 소유자와 약국 재고](../backend/src/orders/infrastructure/migrations/014-pharmacy-inventory.ts)
- [마이그레이션 실행기](../backend/src/database/migrate.ts) · [공급처 비교 SQL](../backend/src/orders/infrastructure/postgres-order.repository.ts)

## 약국 위치 좌표

회원 도메인의 `015-member-pharmacy-coordinates` 마이그레이션은 `members`에 위도·경도를 추가합니다. 두 값은 모두 `NULL`이거나 모두 유효 범위의 값이어야 하며, 좌표가 있는 회원은 약국명이 있어야 합니다. 기존 회원은 두 값이 `NULL`인 상태로 유지됩니다. 신규 가입 시 검색 좌표를 저장하거나 주소를 변환하며, 변환에 실패하면 두 값을 `NULL`로 저장합니다.
