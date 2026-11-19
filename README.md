# 온유 · 약국 발주 데모

NestJS가 재고를 판정하고, Next.js에서 처리 근거를 보여주며, 조회 전용 AI가 원인과 다음 조치를 설명하는 로컬 데모입니다. 품목·약국·공급처는 모두 가상이며 실제 발주는 전송하지 않습니다.

설계 문서: [DB 테이블·ERD](docs/database.md) · [백엔드](docs/backend.md) · [프론트엔드](docs/frontend.md) · [약국 회원가입 관련 법령](docs/pharmacy-registration-law.md)

[기능별 흐름도와 설계 노트](docs/technical-notes/README.md)에서 로그인, 회원가입, 발주, 서류 검증의 처리 순서를 볼 수 있습니다.

## 실행

Node.js 24 이상이 필요합니다. 지정된 PostgreSQL 서버에 접근할 수 있어야 합니다.

프론트와 백엔드는 서로 다른 터미널에서 실행합니다. 각 폴더는 자체 `package.json`, `package-lock.json`, `node_modules`를 갖는 독립 프로젝트입니다. 상위 폴더에서는 npm 명령을 실행하지 않습니다.

```bash
# 터미널 1 — 백엔드
cd backend
npm ci
cp -n .env.example .env
# .env의 POSTGRES_PASSWORD를 설정한 뒤 실행
npm run dev
```

```bash
# 터미널 2 — 프론트엔드
cd frontend
npm ci
npm run dev
```

- 화면: http://127.0.0.1:3100
- 서버 상태: http://127.0.0.1:4100/health
- 종료: 실행한 터미널에서 `Ctrl+C`
- DB: `192.168.0.112:5433`의 PostgreSQL 데이터베이스 `약국`
- 두 서버 모두 기본적으로 루프백 주소에서만 수신합니다.

## 2분 시연

1. **데모 케어정**을 선택합니다. 시나리오 실험실에서 **재고 2개로 설정**을 누르고, **3개 발주 요청**을 합니다.
2. 주문 상세에서 **발주 실패**, 당시 재고 **2개**, 요청 수량 **3개**, 서버 처리 시각을 확인합니다.
3. **입고 후 7개로 설정** → **AI로 원인 확인**을 누릅니다. 과거 재고 2개와 분석 시 조회 재고 7개가 구분됩니다.
4. **재발주 준비**를 누릅니다. 이것은 초안만 만듭니다. 수량 확인 후 **발주 요청**을 눌러야 새 주문이 생성됩니다. 이때 서버가 현재 재고를 다시 판정합니다.
5. 재발주가 접수되면 현재 재고는 4개가 됩니다. 원주문 링크를 열면 과거의 실패 기록은 그대로 남아 있습니다.

시나리오 재고 변경은 기존 주문을 지우지 않습니다. 분석 결과를 띄운 상태에서 재고를 바꾸면 기존 분석이 오래된 정보라는 안내도 확인할 수 있습니다. 최초 빈 화면 안내는 처음 생성한 DB 기준이며, 시연 이후에는 재고 2개 설정부터 시작하세요.

## AI 연결

기본 모드는 **규칙 기반 데모**입니다. 실제 AI 응답처럼 표시하지 않으며, 동일한 읽기 도구를 실행한 뒤 규칙으로 설명합니다.

```bash
cp -n backend/.env.example backend/.env
```

`backend/.env`에 `OPENAI_API_KEY`를 입력하고 서버를 재시작합니다. 키는 브라우저에 전달되지 않으며 Git에서 제외됩니다. `OPENAI_MODEL` 기본값은 `gpt-4.1-mini`이고 계정에서 사용할 수 있는 Responses API·함수 호출·구조화 출력 지원 모델로 변경할 수 있습니다.

실제 모드는 OpenAI Responses API를 사용합니다. 모델이 `get_order_history`, `get_current_inventory`를 호출하면 서버가 선택된 주문 범위에서만 실제 DB를 읽고 결과를 반환합니다. 두 근거가 모두 확보된 뒤 구조화된 설명을 요청합니다. 쓰기 도구는 제공하지 않습니다. 호출은 최대 6회이며, 각 요청의 제한 시간은 20초입니다. 실패하면 503과 오류 안내를 반환하며 규칙 기반 결과로 몰래 대체하지 않습니다.

API 호출에는 가상 주문 이력과 공급처 재고가 전달됩니다. 실제 서비스에서는 개인정보 처리와 공급처 데이터 사용 정책을 별도로 설계해야 합니다.

**실제 외부 모델 호출은 아직 미검증**입니다. 현재 검증은 규칙 기반 모드와 모의 모델을 통한 도구 호출 계약을 대상으로 했습니다. 키를 연결한 뒤 2분 시연을 다시 수행해 실제 모델의 설명과 조회 근거를 비교하세요.

## 구조와 책임

두 프로젝트 사이에는 소스 import, 공통 npm 패키지, npm workspace 의존성이 없습니다. 프론트는 HTTP로만 백엔드와 통신합니다. API 응답 타입은 각 프로젝트가 소유하며, 계약을 변경할 때 두 정의를 함께 갱신해야 합니다. 각 폴더를 다른 위치로 옮겨도 독립 설치·빌드가 가능합니다.

VS Code에서는 `pharmacy-order-demo.code-workspace`를 열면 두 프로젝트가 표시됩니다. 각각 별도 VS Code 창으로 열어도 됩니다.

```text
frontend/                 Next.js App Router · 발주, 주문 상세, 분석 UI
backend/src/app.module.ts       NestJS 기능 모듈 조립
backend/src/database/           PostgreSQL 연결, 트랜잭션, 공통 마이그레이션 실행기
backend/src/orders/             발주 API와 재고 판정
backend/src/catalog/            품목·공급처 테이블 정의
backend/src/inventory/          공급처별 판매 항목과 재고 API
backend/src/members/            약국 회원과 세션 API
backend/src/analysis/           조회 전용 에이전트 · 규칙 기반/실제 AI 모드
backend/test/            도메인 및 HTTP 통합 테스트
frontend/types/api.ts    프론트의 HTTP 응답 타입
backend/src/common/contracts.ts 백엔드 API 계약 타입
```

```mermaid
sequenceDiagram
    actor Operator as 운영자
    participant Web as Next.js
    participant API as NestJS
    participant DB as PostgreSQL
    participant AI as AI 모델
    Operator->>Web: 3개 발주 요청
    Web->>API: POST /orders + 요청 키
    API->>DB: 트랜잭션 시작 · 재고 2개 조회
    API->>DB: 실패 사유·수량·당시 재고·시각 저장
    API-->>Web: 실패한 주문 기록
    Operator->>Web: AI로 원인 확인
    Web->>API: POST /orders/:id/analysis
    API->>AI: 조회 도구 제공
    AI->>API: 주문 이력·현재 재고 조회 요청
    API->>DB: 선택된 주문과 품목 조회
    API-->>AI: 과거 판정과 현재 조회 결과
    AI-->>API: 원인 설명·다음 조치 제안
    API-->>Web: 설명 + 실제 조회 근거 + 도구 기록
    Note over Operator,API: 재발주는 운영자가 별도로 요청하고 서버가 다시 판정
```

- 재고는 **공급처의 발주 가능 재고**입니다. 약국의 보유 재고와 구별합니다.
- `stockAtDecision`은 서버가 판정한 당시 값으로, 이후 입고·재발주로 덮어쓰지 않습니다.
- `processedAt`은 서버가 생성한 UTC 시각이며 화면에서는 KST로 표시합니다.
- 성공 주문은 재고 행을 잠그고 재고 차감과 주문 저장을 같은 PostgreSQL 트랜잭션에서 수행합니다. 실패 주문은 재고를 차감하지 않습니다.
- 요청 키와 요청 내용이 같으면 기존 주문을 반환합니다. 같은 키에 다른 내용을 보내면 409를 반환합니다. 브라우저는 통신 오류 후 같은 입력을 재시도할 때 기존 키를 유지합니다.
- 조회 근거의 숫자는 모델이 생성한 값이 아니라 서버 조회 결과입니다. 모델의 설명은 여전히 검토 대상이며, UI에 근거와 조회 시각을 함께 제공합니다.

## API

화면은 동일 출처의 `/api/*`를 호출하고 Next.js가 NestJS로 프록시합니다.

| 메서드 | NestJS 경로            | 역할                       |
| ------ | ---------------------- | -------------------------- |
| GET    | `/health`              | 상태와 분석 모드           |
| GET    | `/inventory`           | 현재 공급처 재고           |
| GET    | `/orders`              | 최근 100개 주문            |
| GET    | `/orders/:id`          | 불변 판정 정보와 처리 이력 |
| GET    | `/orders/:id/supplier-offers` | 같은 품목의 공급처별 현재 재고 |
| POST   | `/orders`              | 서버 판정과 주문 기록 생성 |
| POST   | `/orders/:id/analysis` | 읽기 전용 원인 분석        |
| POST   | `/demo/inventory/:id`  | 시연용 현재 재고 설정      |

발주 본문: `{ "itemId": "item-001", "quantity": 3 }`. 헤더 `idempotency-key`에는 UUID가 필요합니다. 재발주에는 `parentOrderId`를 추가합니다. 수량은 1~10,000의 정수만 허용하고, 알 수 없는 필드는 거부합니다.

재고 부족도 **실패한 주문 기록 생성 자체는 성공**한 것이므로 HTTP 201과 `status: FAILED`, `reasonCode: INSUFFICIENT_STOCK`을 반환합니다. 전송 오류와 업무상 실패를 구별하는 설계입니다.

## 검증

```bash
# backend 폴더에서
npm test
npm run typecheck
npm run build
```

```bash
# frontend 폴더에서
npm run typecheck
npm run build
```

2026-11-13 로컬 검증:

- 자동 테스트 11개 통과: 재고 부족, 경계 수량, 중복 요청, 입력 오류, 재발주, 파일 DB 재시작, 과거·현재 구분, 분석 후 재고 변경, AI 도구 호출, AI 오류, HTTP 동시 발주.
- NestJS·Next.js 프로덕션 빌드 통과.
- 브라우저에서 실패 → 입고 모의 → 설명 → 운영자 재발주 접수 → 원주문 보존 확인.
- 좁은 화면과 데스크톱 분기 확인, 키보드 수량 입력 및 초안 취소 버튼 이동 확인. 자동 접근성 감사나 성능 측정은 수행하지 않았습니다.

## 범위와 한계

현재는 **한 운영자가 로컬에서 시연하는 데모**입니다. 회원가입과 로그인은 구현되어 있습니다. 회원별 주문 접근 권한, 공급처 실연동, 배송, 취소, 부분 발주, 결제, 배포는 후속 범위입니다. 시연용 재고 변경 API도 인증 없이 노출되므로 이 구성을 그대로 공개 서비스로 배포하지 않습니다.

주문 목록은 최근 100건만 반환합니다. AI 분석은 화면 세션에만 남으며 분석 이력 DB 저장, 평가 데이터셋, 외부 API 비용 제한과 사용자별 호출 제한은 아직 없습니다. 읽은 재고가 발주 시점에도 같다는 보장은 없으며, 최종 판정은 항상 재발주 API에서 다시 합니다.

사용자가 시나리오와 역할 경계를 정했고, 이 초기 구현·화면·테스트·문서는 AI 보조로 생성했습니다. 지원 자료에서는 구현 내용을 직접 검토·수정·검증한 범위를 구분해 설명하는 것이 적절합니다.

## 참고한 공식 문서

- [NestJS 시작하기](https://docs.nestjs.com/first-steps)
- [Next.js 설치와 프로젝트 구성](https://nextjs.org/docs/app/getting-started/installation)
- [OpenAI 함수 호출](https://developers.openai.com/api/docs/guides/function-calling)
