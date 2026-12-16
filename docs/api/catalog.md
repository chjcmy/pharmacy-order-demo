# 품목 조회와 서버 상태 API

아래 경로는 Next.js에서 앞에 `/api`를 붙여 호출합니다. 조회에는 회원 세션이 필요하지 않습니다.

[API 목차](README.md) · [의약품 검색](../../backend/src/catalog/drug-product-search/presentation/catalog.controller.ts) · [공급부족 조회](../../backend/src/catalog/supply-shortages/presentation/supply-shortages.controller.ts) · [InventoryController](../../backend/src/inventory/supplier-inventory/presentation/inventory.controller.ts) · [AnalysisController](../../backend/src/analysis/order-analysis/presentation/analysis.controller.ts)

## `GET /catalog/drug-products`와 `GET /catalog/drug-products/mfds`

- **입력** 검색 기준 `category`는 `productName` 또는 `mainIngredient`입니다. 검색어 `q`는 공백을 제외하고 1~100자입니다. 제품명 기준의 9자리 숫자는 품목코드로 조회합니다. 입력값이 잘못됐으면 `400`과 문자열 `message`를 반환합니다.
- **기본 검색** PostgreSQL의 `drug_products`에서 선택한 기준으로 조회합니다. 결과가 없으면 빈 배열을 반환합니다. 쿼리 없이 호출하면 기본 품목 목록을 반환합니다.
- **식약처 직접 검색** 선택한 기준으로 식약처를 한 번 조회하고, 품목코드로 중복을 제거해 허가 품목과 업체 정보를 저장합니다.
- **응답** 두 검색은 `200`과 `{ items, hasMore, source }`를 반환합니다. 출처는 각각 `saved`와 `MFDS`입니다. 최대 50건과 품목별 판매 항목 ID `offerIds`를 포함합니다.

```mermaid
sequenceDiagram
    participant B as 약국 검색 화면
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    participant E as 식약처 제품 허가 API
    alt 검색
        B->>N: GET /api/catalog/drug-products
        N->>A: GET /catalog/drug-products
        A->>D: 선택한 기준으로 조회
    else 식약처에서 검색
        B->>N: GET /api/catalog/drug-products/mfds
        N->>A: GET /catalog/drug-products/mfds
        A->>E: 선택한 기준으로 조회
        A->>D: 허가 품목 저장과 판매 항목 ID 조회
    end
    A-->>N: 품목과 offerIds 및 출처
    N-->>B: 품목 선택 목록
```

**관련 테이블 ERD**

```mermaid
erDiagram
    products ||--o{ supplier_offers : "product_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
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

## `GET /catalog/products`

- **입력** `itemName`(필수), `entpName`(선택), `pageNo`(기본 1), `numOfRows`(기본 20, 최대 100)를 받습니다.
- **처리·응답** `MFDS_PRODUCT_SERVICE_KEY`로 식약처 제품 허가 API를 직접 조회합니다. `200`으로 `source`, 페이지 정보, 품목코드·제품명·업체명·전문/일반 구분·포장단위·주성분·저장방법·성상·허가일자를 반환합니다. 해당 경로에서는 결과를 DB에 저장하지 않습니다.
- **오류** 입력 오류는 `400`, 키 설정 오류는 `503`, 식약처 응답 오류는 `502`입니다. 품목 검색의 식약처 조회에도 같은 제품 허가 키를 사용합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant E as 식약처 제품 허가 API
    B->>N: GET /api/catalog/products
    N->>A: GET /catalog/products
    A->>A: 품목명과 페이지 값 확인
    A->>E: 제품 허가정보 직접 조회
    E-->>A: 허가 품목과 페이지 정보
    A-->>N: 200 정규화한 제품 허가정보
    N-->>B: 제품 허가정보
```

**ERD** · 이 API는 PostgreSQL 테이블을 사용하지 않습니다.

## `GET /catalog/shortages`

- **입력** `GET /catalog/products`와 같은 검색어·업체명·페이지 형식을 받습니다.
- **처리·응답** 별도 `MFDS_SHORTAGE_SERVICE_KEY`로 식약처 공급부족 보고를 조회합니다. `200` 응답에는 페이지 정보와 품목별 예정일·부족 사유·공급 예상 회복일·보고일 등이 들어갑니다. DB에는 저장하지 않습니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant E as 식약처 공급부족 API
    B->>N: GET /api/catalog/shortages
    N->>A: GET /catalog/shortages
    A->>A: 품목명과 페이지 값 확인
    A->>E: 공급부족 보고 직접 조회
    E-->>A: 보고와 페이지 정보
    A-->>N: 200 공급부족 정보
    N-->>B: 공급부족 보고
```

**ERD** · 이 API는 PostgreSQL 테이블을 사용하지 않습니다.

## `GET /inventory`

- **처리·응답** `supplier_offers`에 제품·공급처·허가 품목을 조인해 판매 항목 ID, 품목명, 포장 규격, 공급처, 현재 재고, 변경 시각 등을 `200`으로 배열에 반환합니다.
- **발주 연결** 발주 폼은 이 목록을 쓰고, 허가 품목이 선택되면 해당 품목의 `offerIds`로 목록을 좁힙니다. 발주 요청 때는 백엔드가 재고를 다시 확인합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/inventory
    N->>A: GET /inventory
    A->>D: 모든 판매 항목의 규격과 공급처 및 허가 품목 조인
    A-->>N: 200 판매 항목과 현재 재고
    N-->>B: 발주 가능 재고
```

**관련 테이블 ERD**

```mermaid
erDiagram
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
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

## `POST /demo/inventory/:id`

- **입력** 시연용 경로입니다. 판매 항목 ID와 `{ stock }`을 받습니다. 재고는 0~10,000 정수입니다.
- **처리·응답** `production`에서는 `404`입니다. 그 외 환경에서는 별도 로그인 검사 없이 판매 항목을 잠그고 재고와 변경 이력 `DEMO_STOCK_SET`을 저장한 뒤 `201`로 갱신된 판매 항목을 반환합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/demo/inventory/:id
    N->>A: POST /demo/inventory/:id
    alt 운영 환경
        A-->>N: 404 시연 기능 차단
    else 운영 외 환경
        A->>D: 판매 항목 잠금과 시연용 재고 변경 및 이력 저장
        A-->>N: 201 갱신된 판매 항목
    end
    N-->>B: 재고 변경 결과
```

**관련 테이블 ERD**

```mermaid
erDiagram
    supplier_offers ||--o{ inventory_changes : "itemId"
    products ||--o{ supplier_offers : "product_id"
    suppliers ||--o{ supplier_offers : "supplier_id"
    drug_products o|--o{ products : "drug_item_code"
    pharmaceutical_companies o|--o{ drug_products : "pharmaceutical_company_id"
    pharmaceutical_companies o|--o| suppliers : "pharmaceutical_company_id"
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

## `GET /health`

- **처리·응답** `200`으로 `{ status: "ok", analysisMode }`를 반환합니다. `analysisMode`는 `demo` 또는 `ai`입니다. 이 라우트는 요청을 처리할 때 DB나 외부 서비스에 접속하지 않습니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    B->>N: GET /api/health
    N->>A: GET /health
    A->>A: 응답 상태와 현재 분석 모드 확인
    A-->>N: 200 status와 analysisMode
    N-->>B: 서버 상태
```

**ERD** · 이 API는 PostgreSQL 테이블을 사용하지 않습니다.
