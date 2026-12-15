# 온유 · 약국–공급처 B2B 발주 시스템

약국이 의약품을 검색해 공급처별 단가와 발주 가능 재고를 비교하고, 결제·출고·입고까지 처리하는 B2B 발주 시스템입니다.
재고 판정과 주문 처리는 NestJS가 맡습니다.

> 포트폴리오 프로젝트입니다. 계정은 가상이며 결제는 토스페이먼츠 테스트 결제를 사용합니다. 실제 발주는 전송하지 않습니다.

**기술 스택** Next.js · NestJS · TypeScript · PostgreSQL · TypeORM · Redis · SSE

## 깊게 다룬 세 가지 문제

### 1. 결제 준비 중에 재고를 어떻게 예약할 것인가

결제창이 열려 있는 동안 다른 약국이 같은 재고를 가져가면, 결제를 마친 약국의 발주가 실패합니다.
그래서 결제 준비 시점에 포장 단위 재고 행에 결제 ID를 기록해 예약하고, `SKIP LOCKED`로 다른 결제와 겹치지 않게 골라 잡습니다.
같은 요청이 중복으로 들어오면 advisory lock과 내용 fingerprint로 같은 요청인지 구분하고, 결제 승인과 발주 확정이 끝나면 예약 행을 소비합니다.

- 아직 남은 것: 결제를 포기했을 때 예약을 만료·해제하는 경로는 다음 단계입니다.

### 2. 공급처가 바꾼 가격·재고를 발주 화면에 어떻게 바로 보여줄 것인가

공급처가 재고를 추가하면 PostgreSQL 커밋 뒤 Redis의 발주 가능 수량을 갱신하고 SSE로 화면에 알립니다.
메인 서버는 발행만 하고, 연결 유지와 전송은 전용 SSE 워커가 맡는 구조로 옮기는 중입니다.
Pub/Sub은 끊긴 동안의 메시지를 재생하지 않으므로, 재연결 때는 워커가 Redis의 최신 수량을 먼저 보내는 방식으로 복구합니다.

### 3. SSE 서버는 몇 연결부터 늘려야 하는가

감으로 정하지 않고 격리된 Linux 컨테이너에서 직접 측정했습니다.

- 10만 연결, 재고 알림 수신 p95: 메인 단독 **1.18초** → 전용 워커 두 대 **0.71초**
- 8만 연결에서 워커를 중간에 켜는 증설 실험: 신규 연결 수립 p95 **597ms → 24ms**, 다만 기존 8만 연결의 지연은 줄지 않는다는 한계도 확인
- 발주 API p95는 공유 DB 상태 변동이 지배해 구성 간 차이를 확정할 수 없었고, 그 사실까지 기록했습니다

수치는 격리된 로컬 실험 환경의 측정값이며 운영 성능이 아닙니다.

## 흐름

- **약국**: 제품명·주성분으로 검색 → 공급처별 단가·재고 비교 → 발주 → 출고된 물건 도착 처리 시 약국 재고 반영. 식약처 허가 품목인데 등록된 판매처가 없으면 품목 등록을 요청할 수 있습니다.
- **공급처**: 판매 품목의 단가·재고 관리, 들어온 주문 출고 처리
- **관리자**: 품목별 등록 요청 약국 수와 최근 요청 시각을 보고 입점 제안 우선순위를 판단

## 개발 기록

설계 판단과 실험 과정은 개발기로 남겼습니다. 판단이 가장 잘 드러나는 글부터 골랐습니다.

- [SSE 워커는 몇 연결부터 늘려야 할까](https://velog.io/@chjcmy/%EC%98%A8%EC%9C%A0-%EA%B0%9C%EB%B0%9C%EA%B8%B0-19%ED%8E%B8-SSE-%EC%9B%8C%EC%BB%A4%EB%8A%94-%EB%AA%87-%EC%97%B0%EA%B2%B0%EB%B6%80%ED%84%B0-%EB%8A%98%EB%A0%A4%EC%95%BC-%ED%95%A0%EA%B9%8C) — p95 목표를 먼저 정하고 8만·9만·10만 연결 실측으로 증설 기준을 도출한 글
- [재고를 워커로 넘겼더니 49ms가 675ms가 됐다](https://velog.io/@chjcmy/온유-개발기-18편-재고를-워커로-넘겼더니-49ms가-675ms가-됐다) — 아웃박스+SQS로 분리했다가 측정 결과가 나빠져 설계를 되돌린 글
- [마지막 1포장을 두 약국이 결제하려 할 때](https://velog.io/@chjcmy/온유-개발기-14편-마지막-1포장을-두-약국이-결제하려-할-때) · [같은 결제 요청이 포장 6개를 잡았다](https://velog.io/@chjcmy/온유-개발기-15편-같은-결제-요청이-포장-6개를-잡았다) — 결제 준비 중 재고 예약과 중복 요청 처리를 다룬 글
- 전체 개발기: [velog @chjcmy](https://velog.io/@chjcmy/posts)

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

### 재고 추가와 실시간 반영

판매자 재고 추가는 PostgreSQL에 저장한 뒤 Redis의 발주 가능 수량을 갱신하고, 해당 품목을 구독하는 화면으로 SSE 알림을 보냅니다.

아웃박스와 SQS를 함께 사용한 경로의 [실험 결과](docs/benchmarks/inventory-worker-latency.md)를 참고할 수 있습니다. SQS 재고 워커는 독립 실행할 수 있으며, 판매자 재고 추가 API는 Redis를 직접 갱신합니다.

## 2분 시연

1. **데모 케어정**을 선택합니다. 시나리오 실험실에서 **재고 2개로 설정**을 누르고, **3개 발주 요청**을 합니다.
2. 주문 상세에서 **발주 실패**, 당시 재고 **2개**, 요청 수량 **3개**, 서버 처리 시각을 확인합니다.
3. **입고 후 7개로 설정**합니다. 과거 실패 기록의 당시 재고 2개는 그대로 남고, 현재 재고만 7개로 바뀝니다.
4. **재발주 준비**를 누릅니다. 이것은 초안만 만듭니다. 수량 확인 후 **발주 요청**을 눌러야 새 주문이 생성됩니다. 이때 서버가 현재 재고를 다시 판정합니다.
5. 재발주가 접수되면 현재 재고는 4개가 됩니다. 원주문 링크를 열면 과거의 실패 기록은 그대로 남아 있습니다.

시나리오 재고 변경은 기존 주문을 지우지 않습니다. 최초 빈 화면 안내는 처음 생성한 DB 기준이며, 시연 이후에는 재고 2개 설정부터 시작하세요.

## 구조와 책임

두 프로젝트 사이에는 소스 import, 공통 npm 패키지, npm workspace 의존성이 없습니다. 프론트는 HTTP로만 백엔드와 통신합니다. API 응답 타입은 각 프로젝트가 소유하며, 계약을 변경할 때 두 정의를 함께 갱신해야 합니다. 각 폴더를 다른 위치로 옮겨도 독립 설치·빌드가 가능합니다.

VS Code에서는 `pharmacy-order-demo.code-workspace`를 열면 두 프로젝트가 표시됩니다. 각각 별도 VS Code 창으로 열어도 됩니다.

```text
frontend/                 Next.js App Router · 발주, 주문 상세 UI
backend/src/app.module.ts       NestJS 기능 모듈 조립
backend/src/database/           PostgreSQL 연결, 트랜잭션, 공통 마이그레이션 실행기
backend/src/orders/             발주 API와 재고 판정
backend/src/catalog/            품목·공급처 테이블 정의
backend/src/inventory/          공급처별 판매 항목과 재고 API
backend/src/members/            약국 회원과 세션 API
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
    Operator->>Web: 3개 발주 요청
    Web->>API: POST /orders + 요청 키
    API->>DB: 트랜잭션 시작 · 재고 2개 조회
    API->>DB: 실패 사유·수량·당시 재고·시각 저장
    API-->>Web: 실패한 주문 기록
    Note over Operator,API: 재발주는 운영자가 별도로 요청하고 서버가 다시 판정
```

- 재고는 **공급처의 발주 가능 재고**입니다. 약국의 보유 재고와 구별합니다.
- `stockAtDecision`은 서버가 판정한 당시 값으로, 이후 입고·재발주로 덮어쓰지 않습니다.
- `processedAt`은 서버가 생성한 UTC 시각이며 화면에서는 KST로 표시합니다.
- 성공 주문은 재고 행을 잠그고 재고 차감과 주문 저장을 같은 PostgreSQL 트랜잭션에서 수행합니다. 실패 주문은 재고를 차감하지 않습니다.
- 요청 키와 요청 내용이 같으면 기존 주문을 반환합니다. 같은 키에 다른 내용을 보내면 409를 반환합니다. 브라우저는 통신 오류 후 같은 입력을 재시도할 때 기존 키를 유지합니다.

## API

화면은 동일 출처의 `/api/*`를 호출하고 Next.js가 NestJS로 프록시합니다.

| 메서드 | NestJS 경로            | 역할                       |
| ------ | ---------------------- | -------------------------- |
| GET    | `/health`              | 서버 상태                  |
| GET    | `/inventory`           | 현재 공급처 재고           |
| GET    | `/orders`              | 로그인한 약국의 최근 100개 주문            |
| GET    | `/orders/:id`          | 본인 주문의 판정 정보와 처리 이력 |
| GET    | `/orders/:id/supplier-offers` | 같은 품목의 공급처별 현재 재고 |
| POST   | `/orders`              | 서버 판정과 주문 기록 생성 |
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

- 자동 테스트 통과: 재고 부족, 경계 수량, 중복 요청, 입력 오류, 재발주, 파일 DB 재시작, 과거·현재 구분, HTTP 동시 발주.
- NestJS·Next.js 프로덕션 빌드 통과.
- 브라우저에서 실패 → 입고 모의 → 운영자 재발주 접수 → 원주문 보존 확인.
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

주문 목록은 최근 100건만 반환합니다. 읽은 재고가 발주 시점에도 같다는 보장은 없으며, 최종 판정은 항상 재발주 API에서 다시 합니다.

사용자가 시나리오와 역할 경계를 정했고, 이 초기 구현·화면·테스트·문서는 AI 보조로 생성했습니다. 지원 자료에서는 구현 내용을 직접 검토·수정·검증한 범위를 구분해 설명하는 것이 적절합니다.

## 참고한 공식 문서

- [NestJS 시작하기](https://docs.nestjs.com/first-steps)
- [Next.js 설치와 프로젝트 구성](https://nextjs.org/docs/app/getting-started/installation)
