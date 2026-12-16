# 회원과 인증 API

[API 목차](README.md) · [회원 인증](../../backend/src/members/member-auth/presentation/member-auth.controller.ts) · [약국 가입](../../backend/src/members/pharmacy-signup/presentation/pharmacy-signup.controller.ts) · [약국 검색](../../backend/src/members/pharmacy-search/presentation/pharmacy-search.controller.ts) · [MembersService](../../backend/src/members/application/members.service.ts) · [MembersRepository](../../backend/src/members/persistence/members.repository.ts)

## `GET /members/pharmacies`

- **브라우저 경로** `GET /api/members/pharmacies?query=약국명`
- **권한·입력** 로그인 없이 사용합니다. `query`는 공백을 제거한 뒤 1~100자입니다.
- **처리·응답** 카카오 로컬 키워드 검색에 약국 분류 `PM9`로 요청합니다. 도로명 주소를 우선 사용해 `{ id, name, address, coordinates }` 배열을 반환합니다. 유효한 좌표가 없으면 `coordinates`는 `null`입니다. DB에 저장하지 않습니다.
- **오류** 검색어 오류 `400`, 카카오 응답 실패 `502`, 키 미설정 `503`입니다. 가입 화면에서는 주소를 직접 입력할 수 있습니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant E as 카카오 로컬 API
    B->>N: GET /api/members/pharmacies
    N->>A: GET /members/pharmacies
    A->>A: 약국명 검증과 PM9 지정
    A->>E: 키워드로 약국 검색
    E-->>A: 주소와 좌표
    A-->>N: 200 약국 목록
    N-->>B: 약국 목록
```

**ERD** · 이 API는 PostgreSQL 테이블을 사용하지 않습니다.

## `POST /members/business-document`

- **브라우저 경로** `POST /api/members/business-document`
- **권한·입력** 로그인 없이 접근하며, `multipart/form-data`의 `document`에 PDF 한 개를 보냅니다. 파일 제한은 5MB이고 백엔드는 PDF 헤더를 확인합니다.
- **처리·응답** PDF를 임시 파일로 만들고 별도 워커에서 읽습니다. 찾은 사업자등록번호, 개업일, 대표자명만 `200`으로 반환하며 일부 필드는 빠질 수 있습니다. 임시 파일을 정리하고, 이 경로에서는 회원이나 S3 객체를 생성하지 않습니다.
- **오류** 파일 형식 `400`, 판독 실패 `422`, OCR 워커 사용 중 `503`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant E as PDF 판독 워커
    B->>N: POST /api/members/business-document
    N->>A: POST /members/business-document
    A->>A: PDF 형식과 크기 검사
    A->>E: 임시 PDF 저장과 워커 실행
    E-->>A: 텍스트 또는 OCR 결과
    A->>A: 사업자 정보 추출과 임시 파일 삭제
    A-->>N: 200 추출된 항목
    N-->>B: 가입 폼 자동 입력
```

**ERD** · 이 API는 PostgreSQL 테이블을 사용하지 않습니다.

## `POST /members/signup`

- **브라우저 경로** `POST /api/members/signup`
- **권한·입력** 비로그인 약국 가입 요청입니다. `email`, `password`(8~128자), `pharmacyName`, `pharmacyAddress`, `business`가 필요하고 `pharmacyCoordinates`는 선택입니다. `business`에는 `registrationNumber`, `openingDate`(`YYYY-MM-DD`), `representativeName`을 넣습니다. PDF를 보내려면 파일을 `document`, 가입 JSON 문자열을 `registration`으로 담습니다.
- **처리·응답** 국세청 API로 번호·개업일·대표자를 대조합니다. 좌표 입력이 없으면 주소를 카카오로 변환해 보고, 실패하면 좌표 없이 가입할 수 있습니다. 비밀번호를 해시한 뒤, PDF가 있으면 비공개 S3 호환 저장소에 올리고 `members`에 객체 키와 약국 정보를 저장합니다. `201`로 약국 회원 정보를 반환합니다.
- **오류** 대조 불일치 `400`, 이메일 중복 `409`, 국세청 또는 PDF 저장 실패 `503`입니다. 서류 저장 후 회원 생성에 실패하면, 가입에 연결되지 않은 PDF의 삭제를 시도합니다. 개발용 가입 예외는 설정된 테스트 이메일과 테스트 사업자 정보에만 적용됩니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    participant E as 국세청·카카오·S3
    B->>N: POST /api/members/signup
    N->>A: POST /members/signup
    A->>A: 가입 정보와 첨부 PDF 검증
    A->>E: 국세청 사업자 정보 대조
    opt 좌표가 빠졌거나 PDF가 첨부됨
        A->>E: 필요 시 카카오 지오코딩 또는 S3 PDF 저장
    end
    A->>D: 비밀번호 해시와 약국 정보 및 객체 키 저장
    A-->>N: 201 약국 회원 정보
    N-->>B: 가입 결과
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
```

## `POST /members/login`

- **브라우저 경로** `POST /api/members/login`
- **권한·입력** `email`, `password`, 선택값 `accountType`을 받습니다. 역할은 `pharmacy`(기본), `company`, `admin`입니다.
- **처리·응답** 이메일과 역할로 회원을 찾고 저장한 비밀번호 해시를 확인합니다. 24시간 세션을 생성하고 `member_sessions`에 토큰 해시를 저장합니다. NestJS의 `200` 응답은 `{ token, expiresAt }`이며, Next.js는 토큰을 HttpOnly 쿠키에 넣고 브라우저 응답 본문에는 `expiresAt`만 반환합니다.
- **오류** 로그인 정보 또는 계정 역할이 맞지 않으면 `401`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/login
    N->>A: POST /members/login
    A->>D: 이메일과 역할로 계정 조회
    A->>A: 비밀번호 해시 검증과 토큰 생성
    A->>D: 24시간 세션의 토큰 해시 저장
    A-->>N: 200 토큰과 만료 시각
    N-->>B: HttpOnly 쿠키 발급과 만료 시각 응답
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ member_sessions : "member_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    member_sessions {
        text token_hash PK
        uuid member_id FK
        timestamptz expires_at
    }
```

## `POST /members/demo-login`

- **브라우저 경로** `POST /api/members/demo-login?accountType=pharmacy` 또는 `company`
- **권한·입력** 테스트 계정 전용입니다. Next.js는 개발 모드의 `localhost` 또는 `127.0.0.1`에서만 전달합니다. NestJS는 운영 환경을 거부하고 환경 변수의 회원 ID와 테스트 이메일을 대조합니다.
- **처리·응답** `200`으로 로그인과 같은 세션을 만듭니다. 설정이 없거나 대상 계정이 일치하지 않으면 `404`입니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/demo-login
    N->>N: 개발 모드와 로컬 호스트 확인
    N->>A: POST /members/demo-login
    A->>A: 시연 계정 설정 확인
    A->>D: 역할과 설정된 회원 ID 대조
    A->>D: 시연 계정 세션 저장
    A-->>N: 200 토큰과 만료 시각
    N-->>B: HttpOnly 쿠키 발급
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ member_sessions : "member_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    member_sessions {
        text token_hash PK
        uuid member_id FK
        timestamptz expires_at
    }
```

## `GET /members/me`

- **브라우저 경로** `GET /api/members/me`
- **권한·입력** 유효한 세션이 필요합니다.
- **처리·응답** 토큰 해시로 만료되지 않은 세션과 회원을 조회합니다. `200`으로 `id`, `email`, `createdAt`, `accountType`과 역할별 정보를 반환합니다. 약국은 이름·주소·좌표, 공급처는 회사 ID·이름을 포함합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/me
    N->>A: GET /members/me + Bearer
    A->>A: 세션 및 유효한 세션 확인
    A->>D: 만료되지 않은 세션과 회원 정보 조인
    D-->>A: 약국 또는 회사 또는 관리자 정보
    A-->>N: 200 역할별 회원 정보
    N-->>B: 현재 로그인 계정
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ member_sessions : "member_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    member_sessions {
        text token_hash PK
        uuid member_id FK
        timestamptz expires_at
    }
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
```

## `GET /members/admin-overview`

- **브라우저 경로** `GET /api/members/admin-overview`
- **권한·입력** 관리자 세션이 필요합니다. 다른 역할은 `403`입니다.
- **처리·응답** PostgreSQL에서 약국 계정 수, 공급처 계정 수, 제약사 수와 전체 최근 주문 100건을 읽습니다. `200`으로 `{ pharmacies, companyAccounts, companies, orders }`를 반환합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: GET /api/members/admin-overview
    N->>A: GET /members/admin-overview + Bearer
    A->>A: 세션 및 관리자 확인
    par 계정 집계
        A->>D: 약국 계정과 회사 계정 및 제약사 수 읽기
    and 최근 주문
        A->>D: 전체 최근 주문 최대 100건 읽기
    end
    A-->>N: 200 계정 집계와 주문
    N-->>B: 관리자 현황
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ member_sessions : "member_id"
    members o|--o{ orders : "pharmacy_member_id"
    pharmaceutical_companies o|--o{ members : "pharmaceutical_company_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    member_sessions {
        text token_hash PK
        uuid member_id FK
        timestamptz expires_at
    }
    pharmaceutical_companies {
        bigint id PK
        text name UK
    }
    orders {
        text id PK
        text requestKey UK
        uuid pharmacy_member_id FK
        text offer_id FK
        jsonb document
    }
```

## `POST /members/logout`

- **브라우저 경로** `POST /api/members/logout`
- **권한·입력** 본문 없이 호출합니다. NestJS에 직접 요청할 때는 Bearer 헤더가 필요합니다.
- **처리·응답** NestJS는 요청 토큰의 해시로 `member_sessions`에서 세션을 삭제하고 `204`를 반환합니다. Next.js도 `204`로 응답하며 쿠키를 만료시킵니다. 브라우저에 쿠키가 없으면 Next.js에서 바로 `204`로 처리합니다.

**처리 시퀀스**

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    B->>N: POST /api/members/logout
    alt 브라우저에 세션 쿠키 있음
        N->>A: Bearer 토큰 전달
        A->>D: 토큰 해시로 세션 삭제
        A-->>N: 204
    else 브라우저에 세션 쿠키 없음
        N->>N: 백엔드 호출 생략
    end
    N-->>B: 204 쿠키 만료
```

**관련 테이블 ERD**

```mermaid
erDiagram
    members ||--o{ member_sessions : "member_id"
    members {
        uuid id PK
        text email UK
        bigint pharmaceutical_company_id FK
        text business_document_key UK
        boolean is_admin
    }
    member_sessions {
        text token_hash PK
        uuid member_id FK
        timestamptz expires_at
    }
```
