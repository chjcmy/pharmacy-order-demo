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

코드 진입점은 [로그인 폼](../../frontend/app/account/account-form.tsx), [Next.js 회원 API](../../frontend/app/api/members/%5Baction%5D/route.ts), [NestJS 회원 서비스](../../backend/src/members/application/members.service.ts)입니다.
