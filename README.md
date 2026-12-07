# 온유 · 약국 발주 데모

NestJS가 재고를 판정하고, Next.js에서 처리 근거를 보여주며, 조회 전용 AI가 원인과 다음 조치를 설명하는 로컬 데모입니다. 품목·약국·공급처는 모두 가상이며 실제 발주는 전송하지 않습니다.

설계 문서: [DB 테이블·ERD](docs/database.md) · [백엔드](docs/backend.md) · [API별 처리 흐름](docs/api/README.md) · [프론트엔드](docs/frontend.md) · [약국 회원가입 관련 법령](docs/pharmacy-registration-law.md)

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
| GET    | `/orders`              | 로그인한 약국의 최근 100개 주문            |
| GET    | `/orders/:id`          | 본인 주문의 판정 정보와 처리 이력 |
| GET    | `/orders/:id/supplier-offers` | 같은 품목의 공급처별 현재 재고 |
| POST   | `/orders`              | 서버 판정과 주문 기록 생성 |
| POST   | `/orders/:id/analysis` | 읽기 전용 원인 분석        |
| POST   | `/demo/inventory/:id`  | 시연용 현재 재고 설정      |

발주 및 주문 조회에 약국 계정의 Bearer 세션이 필요합니다. 발주 본문: `{ "itemId": "item-001", "quantity": 3 }`. 헤더 `idempotency-key`에는 UUID가 필요합니다. 재발주에는 `parentOrderId`를 추가합니다. 수량은 1~10,000의 정수만 허용하고, 알 수 없는 필드는 거부합니다.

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

## CI/CD 설계안

- **CI** · [검증 워크플로](.github/workflows/ci.yml)는 `main` 대상 PR과 `main`에 대한 푸시에서 GitHub Actions가 Linux·Node.js 24로 백엔드의 `npm test`와 샘플 PDF의 `npm run test:ocr`, 프런트엔드의 `npm run build`를 두 작업으로 실행하도록 구성합니다. PostgreSQL 통합 테스트를 추가할 때는 CI에서 임시 DB를 실행합니다.
- **CD** · 시드니 리전(`ap-southeast-2`)의 EC2를 1차 배포 대상으로 사용합니다. 첫 시연 배포는 로컬에서 수동으로 실행합니다. 이후 GitHub Actions에서 검증을 통과한 커밋만 수동 승인으로 배포하고, OIDC 임시 자격 증명으로 AWS에 접근하는 방안을 검토합니다. 배포 뒤 상태와 DB 연결을 확인하고, 되돌릴 앱 버전을 기록합니다. [GitHub Actions의 AWS OIDC 설정](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)
- **NAS 연결** · 시드니 EC2의 NestJS는 Tailscale 사설망을 통해 Synology NAS의 PostgreSQL(`5433`)에 있는 `약국` DB를 사용합니다. 전환 전 마이그레이션 기록 16개를 확인했습니다. NAS Redis(`6379`)는 네트워크 요청에 인증 필요(`NOAUTH`)로 응답했으며, NestJS에는 아직 연결하지 않았습니다.

### 클라우드 구성도

2026년 11월 21일 시드니에 시연용 EC2 `pharmacy-demo`(`t3.small`)를 생성했습니다. 초기에는 Next.js, NestJS와 시연용 PostgreSQL 17을 한 인스턴스에서 실행했습니다. 현재 두 앱은 EC2에서 실행되며, NestJS는 NAS 데이터베이스에 사설망으로 접속합니다. 기존 EC2 테스트 DB는 전환 전 확인용으로 보관합니다.

첫 배포는 로컬 작업본을 사용했습니다. EC2에서 두 앱을 프로덕션 모드로 빌드하고 PostgreSQL 마이그레이션 16개를 적용했습니다. SSH 터널을 통해 홈 화면과 JavaScript 파일 응답, 테스트 약국 로그인, 세션을 이용한 주문 목록 조회, 로그아웃 후 기존 세션 거부를 확인했습니다.

EC2 공인 IP의 3100번 포트는 배포용 Mac의 공인 IP 한 개에서만 접속할 수 있습니다. EC2의 `pharmacy-preview.socket`이 요청을 Next.js로 전달합니다. 직접 접속은 HTTP이며, 로그인 시연에는 SSH 터널을 사용합니다.

배포용 Mac에서 터널이 닫혔다면 아래 명령으로 다시 연결한 뒤 `http://127.0.0.1:13100`을 엽니다.

```sh
ssh -F ~/.ssh/pharmacy-ec2-sydney/config -N -L 127.0.0.1:13100:127.0.0.1:3100 pharmacy-ec2-sydney
```

아래는 현재 NAS 연결을 바탕으로 HTTPS, S3 및 자동 배포를 추가하는 운영 구성안입니다.

```mermaid
flowchart TD
    user["약국 · 공급처 브라우저"]
    git["GitHub 저장소"]
    ci["GitHub Actions<br/>백엔드 테스트 · OCR · 프런트 빌드"]

    subgraph cloud["AWS 배포안"]
        subgraph ec2["EC2 한 대"]
            web["Next.js"]
            api["NestJS"]
        end
        ssm["SSM Parameter Store<br/>DB 비밀번호 · 외부 API 키"]
        s3[("Amazon S3 비공개 버킷<br/>가입 서류 PDF")]
    end

    vpn["사설 VPN 연결<br/>구축 예정"]
    subgraph nas["Synology NAS · 실행 중"]
        pg[("PostgreSQL · RDS 역할<br/>주문 · 회원 · 재고")]
        redis[("Redis · ElastiCache 역할<br/>설치 완료 · 앱 미연결")]
    end

    user -->|HTTPS| web
    web -->|내부 API| api
    ssm -->|서버 시작 시 설정 로드| api
    git --> ci
    ci -->|OIDC 인증 후 수동 배포| ec2
    api -->|EC2 실행 역할| s3
    api --> vpn
    vpn --> pg
    vpn -. 향후 연결 .-> redis
```

AWS 배포에서 NestJS는 EC2 실행 역할로 비공개 S3 버킷에 가입 서류를 저장하고 PostgreSQL에는 객체 키를 기록합니다. PostgreSQL과 Redis는 NAS에서 운영하며, EC2는 사설 접속 주소를 사용합니다. 현재 Redis는 NAS 내부에만 바인딩되어 있어 앱에서 사용할 때 사설 경로를 추가해야 합니다. [AWS SDK 인증 체인](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)

[AWS 관리형 배포 구성도](docs/aws-architecture.svg)에서는 같은 앱을 Amazon RDS for PostgreSQL, Amazon ElastiCache for Redis OSS, Amazon S3로 운영하는 구성을 볼 수 있습니다.

### 환경 변수 관리

- 로컬에서는 NestJS의 `backend/.env`와 Next.js의 `frontend/.env.local`을 사용합니다. Git에는 필요한 항목과 예시를 보여주는 각 앱의 `.env.example`을 올립니다.
- CI에서는 샘플 PDF와 테스트용 설정으로 검증합니다. PostgreSQL 통합 테스트가 필요하면 CI에서 임시 PostgreSQL을 실행합니다.
- 운영 배포에서는 DB 비밀번호와 외부 API 키를 배포 리전의 SSM Parameter Store에 `SecureString`으로 저장하고, EC2의 백엔드 실행 역할에 필요한 항목을 읽을 권한을 부여하는 방안을 검토합니다. GitHub Actions의 OIDC 역할은 배포에 사용합니다. Next.js의 `API_ORIGIN`은 서버용 설정이며, 같은 EC2에서 기본 포트를 사용하면 `http://127.0.0.1:4100`입니다. 주소를 변경하는 구성에서는 Next.js rewrites의 빌드 시점 설정과 회원 API의 런타임 설정을 같은 값으로 맞춥니다. [Parameter Store 암호화](https://docs.aws.amazon.com/systems-manager/latest/userguide/secure-string-parameter-kms-encryption.html)

## 범위와 한계

현재는 **접속 IP를 제한한 시연용 앱**입니다. 회원가입과 로그인은 구현되어 있습니다. 약국 회원은 자신이 발주한 주문을 조회할 수 있습니다. 환경이 `production`이면 시연용 재고 변경 API는 404를 반환합니다. 발주 취소와 배송 중 회송 상태는 [백엔드 문서](docs/backend.md#발주-취소와-배송-중-회송)에 정리했습니다. 택배사·결제 실연동, 부분 발주, 공개 배포는 후속 범위입니다.

주문 목록은 최근 100건만 반환합니다. AI 분석은 화면 세션에만 남으며 분석 이력 DB 저장, 평가 데이터셋, 외부 API 비용 제한과 사용자별 호출 제한은 아직 없습니다. 읽은 재고가 발주 시점에도 같다는 보장은 없으며, 최종 판정은 항상 재발주 API에서 다시 합니다.

사용자가 시나리오와 역할 경계를 정했고, 이 초기 구현·화면·테스트·문서는 AI 보조로 생성했습니다. 지원 자료에서는 구현 내용을 직접 검토·수정·검증한 범위를 구분해 설명하는 것이 적절합니다.

## 참고한 공식 문서

- [NestJS 시작하기](https://docs.nestjs.com/first-steps)
- [Next.js 설치와 프로젝트 구성](https://nextjs.org/docs/app/getting-started/installation)
- [OpenAI 함수 호출](https://developers.openai.com/api/docs/guides/function-calling)
