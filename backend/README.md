# 약국 발주 백엔드 · NestJS

이 폴더는 독립적인 npm 프로젝트입니다. 프론트엔드나 상위 npm 프로젝트 없이 설치·테스트·실행할 수 있습니다.

## 실행

Node.js 24 이상에서 이 폴더를 열고 실행하세요.

```bash
npm ci
cp -n .env.example .env
# .env의 POSTGRES_PASSWORD를 설정한 뒤 실행
npm run dev
```

서버는 http://127.0.0.1:4100 에서 실행되며 `/health`에서 상태를 확인합니다. 발주 데이터는 `192.168.0.112:5433`의 PostgreSQL 데이터베이스 `onyu_pharmacy_typeorm`에 저장합니다. 접속 정보는 `.env`에 설정합니다.

사업자등록증 PDF 자동 입력에 필요한 OCR 라이브러리와 한글·영문 모델은 `npm ci`로 설치됩니다. [OCR 처리와 테스트](../docs/technical-notes/document-ocr.md#ocr-테스트-실행)

## AI 연결

```bash
cp -n .env.example .env
```

`.env`에 `OPENAI_API_KEY`를 입력하고 서버를 재시작하세요. 키가 없으면 규칙 기반 데모로 동작합니다. 실제 AI는 주문 이력·현재 재고 조회 도구만 사용합니다. 실제 외부 모델 호출은 아직 검증하지 않았습니다.

## 검증과 프로덕션 실행

```bash
npm test
npm run typecheck
npm run build
npm start
```

## 백엔드 폴더 구조

| 모듈 | 역할 | 소유 테이블 |
| --- | --- | --- |
| `catalog` | 품목, 포장 규격, 공급처 기준 정보 | `products`, `suppliers` |
| `inventory` | 공급처별 판매 항목, 재고 및 변경 이력 | `supplier_offers`, `inventory_changes` |
| `orders` | 발주 판정, 원주문을 연결한 재발주, 주문 이력 | `orders` |
| `members` | 약국 회원과 로그인 세션 | `members`, `member_sessions` |
| `analysis` | 주문·재고를 읽어 실패 원인과 다음 조치 설명 | 조회 전용 |

각 모듈의 `domain/`에는 업무 규칙, `application/`에는 처리 순서와 필요한 인터페이스, `persistence/`에는 PostgreSQL 저장소와 엔티티, `integrations/`에는 외부 서비스 연동, `presentation/`에는 HTTP 컨트롤러를 둡니다. `database/`는 TypeORM 연결과 트랜잭션 도구를 제공하고, `app.module.ts`가 기능 모듈을 조립합니다.

주문 처리 흐름은 `orders/application/orders.service.ts`에 있습니다. 주문 저장소가 PostgreSQL 트랜잭션을 열고, 재고 저장소가 같은 트랜잭션에서 판매 항목을 잠그고 차감합니다. 재발주는 실패한 원주문과 같은 품목·포장 규격이라면 다른 공급처의 판매 항목으로도 요청할 수 있습니다. 기존 API의 `itemId`는 공급처별 판매 항목 ID이며, 주문 응답에는 판정 당시의 품목명·공급처명·재고가 남습니다.

## DB 마이그레이션

빈 DB에는 `database/migrations/initial-pharmacy-schema.ts`의 TypeORM 마이그레이션을 적용합니다. 후속 마이그레이션은 `database/data-source.ts`에 등록합니다. TypeORM은 `typeorm_migrations`에 적용 이력을 기록합니다.

서버는 시작할 때 마이그레이션을 적용합니다. 서버를 시작하기 전에 DB만 갱신하려면 다음을 실행합니다.

```bash
npm run db:migrate
```

기존 `inventory` 행은 품목명과 포장 규격으로 품목을 묶고, 공급처명으로 공급처를 묶어 판매 항목으로 이전합니다. 기존 ID를 이어받으며, 원본 재고 테이블은 `inventory_legacy`로 보관합니다.

핵심 API: `GET /inventory`, `GET /orders`, `GET /orders/:id`, `POST /orders`, `POST /orders/:id/analysis`. 발주 요청은 UUID 형식의 `idempotency-key` 헤더와 `{ "itemId": "item-001", "quantity": 3 }` 본문을 받습니다.

`GET /orders/:id/supplier-offers`는 주문과 판매 항목, 품목, 공급처를 JOIN해 같은 품목·포장 규격의 공급처를 조회합니다. `isOriginalOffer`로 원주문의 판매 항목을 식별하고, `canFulfill`은 조회 시점 재고가 원주문의 요청 수량 이상인지를 나타냅니다. 실제 재발주 시 서버가 선택한 공급처의 재고를 다시 판정합니다.

모든 품목과 공급처는 가상입니다. 인증과 공급처 실연동은 없으며 `POST /demo/inventory/:id`는 시연용 재고 변경 API입니다. 이 설정 그대로 공개 서비스에 배포하지 않습니다.

기존 SQLite 기록은 백엔드를 중지한 상태에서 `npm run db:import-sqlite`로 한 번 가져올 수 있습니다. 가져오기 완료 기록을 검사해 재실행 시 중복 적재하지 않습니다.

## 회원 API

약국 회원은 이메일, 비밀번호, 약국명으로 가입합니다. 이메일은 소문자로 정규화하고 중복을 막습니다. 비밀번호는 scrypt 해시로 저장하고, 세션 토큰은 발급 시 반환한 뒤 SHA-256 해시만 DB에 저장합니다.

| 메서드와 경로 | 요청 | 응답 |
| --- | --- | --- |
| `POST /members/signup` | `email`, `password` (8~128자), `pharmacyName` | 201 회원 정보, 이메일 중복은 409 |
| `POST /members/login` | `email`, `password` | 200 `token`, `expiresAt` |
| `GET /members/me` | `Authorization: Bearer <token>` | 200 회원 정보, 인증 실패는 401 |
| `POST /members/logout` | `Authorization: Bearer <token>` | 204 해당 세션 폐기 |

세션은 로그인 후 24시간 유효합니다. 회원과 세션은 PostgreSQL `onyu_pharmacy_typeorm` DB에 저장합니다. Next.js의 `/account` 화면에서 가입과 로그인을 할 수 있습니다. 회원별 주문 접근 권한은 후속 기능입니다.

## 식약처 공급부족 조회

[식약처 의약품공급부족 정보](https://www.data.go.kr/data/15056886/openapi.do)의 활용 승인 키를 백엔드 `.env`에 설정합니다. 공공데이터포털의 일반 인증키(Decoding)를 그대로 붙여 넣으면 됩니다.

```dotenv
MFDS_SHORTAGE_SERVICE_KEY=공급부족_API_인증키
```

백엔드를 재시작한 뒤 `GET /catalog/shortages?itemName=테라마이신안연고`를 호출합니다. Next.js를 통해서는 `/api/catalog/shortages`를 사용합니다. `entpName`, `pageNo`, `numOfRows`는 선택 항목입니다.

이 조회는 식약처에 보고된 공급부족 정보를 반환합니다. 발주 가능 재고는 기존 공급처 재고로 판정합니다. 키를 설정하지 않은 경우 공급부족 조회는 HTTP 503을 반환합니다.

## 식약처 의약품 제품 허가정보 조회

[식약처 의약품 제품 허가정보](https://www.data.go.kr/data/15095677/openapi.do)에서 발급받은 인증키는 백엔드 `.env`의 `MFDS_PRODUCT_SERVICE_KEY`에 설정합니다. 백엔드를 재시작하고 `GET /catalog/products?itemName=타이레놀`로 조회할 수 있습니다. Next.js를 통하면 `/api/catalog/products`를 사용합니다. `entpName`, `pageNo`, `numOfRows`는 선택 항목입니다.

허가 상세정보에서 품목기준코드, 품목명, 허가 업체명, 전문·일반 구분, 포장단위를 반환합니다.
