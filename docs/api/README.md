# API 문서

주요 NestJS API의 처리 흐름을 시퀀스로, PostgreSQL에 닿는 경로의 주요 컬럼과 실제 외래 키를 ERD로 정리했습니다. 세션 검증에 쓰는 공통 테이블은 [회원과 인증](members.md#get-membersme)에서 확인할 수 있습니다.

각 API 제목의 경로는 NestJS 기준입니다. 시퀀스의 첫 화살표에서 브라우저 주소나 직접 호출 주소를 확인할 수 있습니다. [판매가 구독 SSE](orders.md#판매가-구독-sse)는 Next.js 동작과 NestJS 연동 상태를 함께 다룹니다. 취소·회송 등의 EC2 적용 이력은 배포 기록을 참고합니다.

| 문서 | 내용 |
| --- | --- |
| [회원과 인증](members.md) | 약국 검색, PDF 읽기, 회원가입, 로그인과 세션, 관리자 현황 |
| [약국 발주와 재고](orders.md) | 판매가 구독, 단가 충돌, 발주, 주문 조회와 분석, 취소, 도착 확인, 약국 재고, 반품 신청 |
| [공급처 업무](suppliers.md) | 허가 품목, 판매 품목, 받은 발주, 택배사 인계, 회송과 반품 수거 |
| [품목 조회와 서버 상태](catalog.md) | 식약처 품목·공급부족, 판매 재고, 서버 응답 확인 |

## 브라우저 요청이 NestJS까지 가는 경로

```mermaid
flowchart LR
    B["브라우저"] -->|"회원·발주 요청"| N["Next.js /api/members/* JSON 경로"]
    N -->|"세션 쿠키 → Bearer"| A["NestJS 컨트롤러"]
    B -->|"판매가 구독"| S["Next.js 전용 SSE 경로"]
    S -.->|"세션 쿠키 → Bearer · 연동 대기"| A
    B -->|"카탈로그·재고·서버 상태"| R["Next.js /api/* rewrite"]
    R --> A
    A --> D["애플리케이션 서비스 또는 저장소"]
    D --> P["PostgreSQL"]
    D --> E["API·서류 저장소<br/>해당 요청에서만 사용"]
```

- Next.js는 `API_ORIGIN`으로 NestJS에 접속합니다. 기본값은 `http://127.0.0.1:4100`입니다.
- 회원 경로는 POST의 `Origin`을 확인합니다. 보호된 경로는 `onyu_member_session` 쿠키를 읽어 `Authorization: Bearer <token>` 헤더로 전달합니다. NestJS는 세션과 역할을 확인하고, 주문·재고·반품은 약국 ID 또는 공급처 회사 ID로 범위를 제한합니다.
- 일반 rewrite는 요청 경로에서 `/api`를 제거합니다. 이 경로에는 쿠키를 Bearer로 바꾸는 로직이 없으므로, 전용 브라우저 경로가 없는 보호 API는 Bearer 인증을 직접 사용해야 합니다.
- Next.js의 판매가 구독 경로는 응답 본문을 스트림으로 전달합니다. NestJS의 최초 응답 헤더를 받는 데 8초 제한을 적용하고, 연결 후에는 브라우저가 요청을 닫을 때까지 스트림을 읽습니다. [판매가 구독 SSE](orders.md#판매가-구독-sse)

| 상태 | 대표 원인 |
| --- | --- |
| `400` | 요청 값이나 형식 오류 |
| `401` | 세션 없음, 만료 또는 로그인 정보 불일치 |
| `403` | 역할 불일치 또는 Next.js의 POST 출처 검증 실패 |
| `404` | 대상이 없거나 본인 범위 밖, 또는 비활성화된 시연 경로 |
| `409` | 주문 상태, 요청 키 재사용, 재고 수량 또는 판매가 불일치 |
| `502` / `503` | 외부 API 오류, 설정 누락 또는 서비스 연결 실패 |

회원 프록시의 NestJS 요청 제한 시간은 일반 8초, 가입 25초, PDF 판독 70초입니다. 발주처럼 데이터를 쓰는 요청은 응답이 늦어져도 서버에 저장됐을 수 있으므로, 결과가 불명확할 때는 동일한 발주 요청 키나 주문 조회로 확인합니다.

[Next.js 회원 프록시](../../frontend/app/api/members/%5Baction%5D/route.ts) · [일반 rewrite](../../frontend/next.config.ts) · [NestJS API 타입](../../backend/src/common/contracts.ts) · [DB 테이블과 ERD](../database.md) · [배포 기록](../../README.md#클라우드-구성도)
