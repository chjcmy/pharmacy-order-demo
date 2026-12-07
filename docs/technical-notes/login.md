# 로그인과 세션 조회

현재 구현된 흐름입니다. 로그인에 성공하면 브라우저는 발주 화면으로 이동하고, 내 정보 조회로 약국 이름을 표시합니다.

```mermaid
sequenceDiagram
    actor U as 사용자
    participant B as 브라우저
    participant F as Next.js 회원 API
    participant N as NestJS 회원 서비스
    participant D as PostgreSQL

    U->>B: 이메일과 비밀번호 입력
    B->>F: POST /api/members/login
    F->>N: POST /members/login
    N->>D: 이메일로 회원 ID와 비밀번호 해시 조회
    D-->>N: 조회 결과
    N->>N: 입력한 비밀번호 검증
    alt 인증 성공
        N->>D: 세션 토큰 해시와 24시간 만료 시각 저장
        N-->>F: 세션 토큰과 만료 시각 반환
        F-->>B: HttpOnly 세션 쿠키 설정
        B->>B: 발주 화면으로 이동
        B->>F: GET /api/members/me + 세션 쿠키
        F->>N: GET /members/me + Bearer 토큰
        N->>D: 토큰 해시로 만료 전 세션과 회원 조회
        D-->>N: 회원 정보
        N-->>F: 회원 정보 반환
        F-->>B: 약국명 표시용 회원 정보
    else 인증 실패
        N-->>F: 401 Unauthorized
        F-->>B: 이메일 또는 비밀번호 확인 안내
    end
```

코드 진입점은 [로그인 폼](../../frontend/app/account/account-form.tsx), [Next.js 로그인 API](../../frontend/app/api/members/login/route.ts), [NestJS 회원 서비스](../../backend/src/members/application/members.service.ts)입니다.

## 로그아웃과 세션 만료

로그아웃이 성공하면 기존 회원 API가 세션 쿠키를 만료시키고 브라우저는 계정 유형에 맞는 로그인 화면으로 이동합니다. 작업 화면 진입 시나 회원 요청 중에 세션이 없거나 만료돼 `401`을 받으면 같은 로그인 화면으로 이동합니다. 회원 서버 연결 오류는 기존 오류 안내로 표시합니다.

## 인증 API 라우트

기존 요청 URL에서 로그인, 로그아웃, 세션 조회를 각각 독립된 Next.js 라우트로 처리합니다.

| 요청 | 담당 파일 |
| --- | --- |
| `POST /api/members/login` | [로그인](../../frontend/app/api/members/login/route.ts) |
| `POST /api/members/logout` | [로그아웃](../../frontend/app/api/members/logout/route.ts) |
| `GET /api/members/me` | [세션 조회](../../frontend/app/api/members/me/route.ts) |

NestJS로 요청을 전달하고 세션 쿠키를 설정할 때는 [회원 API 공통 모듈](../../frontend/app/api/members/member-api.ts)을 사용합니다. 약국 주문, 제약사 판매 품목, 관리자 조회 등은 [동적 회원 라우트](../../frontend/app/api/members/%5Baction%5D/route.ts)에서 처리합니다.

로컬 `3100`의 `/account?accountType=admin`에서 **관리자 테스트 계정으로 로그인**을 누르면 `4100`의 NestJS 인증을 거쳐 품목 관심 현황이 있는 관리자 화면으로 이동합니다. 버튼은 개발 모드에서 비공개 테스트 자격 증명이 설정된 경우에 표시합니다.
