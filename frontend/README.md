# 약국 발주 프론트엔드 · Next.js

이 폴더는 독립적인 npm 프로젝트입니다. 상위 폴더나 백엔드 소스를 참조하지 않습니다.

## 실행

Node.js 24 이상에서 이 폴더를 열고 실행하세요.

```bash
npm ci
npm run dev
```

화면은 http://127.0.0.1:3100 에서 열립니다. 발주 기능을 사용하려면 백엔드가 실행 중이어야 합니다.

기본 백엔드 주소는 `http://127.0.0.1:4100`입니다. 다른 주소를 쓰려면 `.env.example`을 `.env.local`로 복사해 `API_ORIGIN`을 수정한 뒤 프론트 서버를 재시작하세요. 브라우저의 `/api/*` 요청을 Next.js가 이 주소로 전달합니다.

## 검증과 프로덕션 실행

```bash
npm run typecheck
npm run build
npm start
```

- `app/`: 페이지와 전역 스타일
- `components/workspace.tsx`: 발주·주문 상세·분석 화면
- `types/api.ts`: 프론트에서 사용하는 HTTP 응답 타입

API 계약을 변경하면 백엔드의 응답과 이 프로젝트의 타입 정의를 함께 맞춰야 합니다. 공유 패키지 의존성은 없습니다. API 키는 프론트에 넣지 않습니다.

## 약국 회원

`/account`에서 약국 회원으로 가입하고 로그인할 수 있습니다. 작업 화면 상단에 로그인한 약국 이름과 로그아웃 버튼이 표시됩니다. Next.js의 회원 라우트는 NestJS 회원 API를 호출하고 세션을 HttpOnly 쿠키로 관리합니다.
