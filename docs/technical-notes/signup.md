# 약국 회원가입

현재 구현된 흐름입니다. 약국 검색에 실패하거나 원하는 약국이 없으면 이름과 주소를 직접 입력해서 가입할 수 있습니다.

```mermaid
sequenceDiagram
    actor U as 사용자
    participant F as Next.js
    participant N as NestJS
    participant K as 카카오 로컬 API
    participant D as PostgreSQL
    participant S as 비공개 AWS S3

    opt 약국 이름으로 검색
        U->>F: 약국 이름 검색
        F->>N: GET /members/pharmacies
        N->>K: 약국 키워드 검색
        K-->>N: 약국명·주소·좌표 목록
        N-->>F: 검색 결과
        F-->>U: 선택할 약국 목록 표시
    end
    U->>F: 약국 선택 또는 이름과 주소 직접 입력
    opt 사업자등록증 PDF로 입력
        U->>F: PDF 선택
        F->>N: POST /members/business-document
        N-->>F: PDF에서 읽은 사업자 정보
    end
    U->>F: 등록번호·개업연월일·대표자 성명을 확인하거나 직접 입력
    U->>F: 이메일과 비밀번호를 입력하고 가입
    F->>N: POST /members/signup (첨부한 PDF 포함)
    N->>N: 가입 입력 검증과 국세청 사업자 정보 대조
    Note over F,N: 국세청 대조를 통과하거나 로컬 데모 조건을 충족하면 회원 저장 진행
    opt 가입 요청에 좌표가 없는 경우
        N->>K: 약국 주소로 좌표 변환 요청
        K-->>N: 좌표 또는 조회 실패
    end
    Note over N,D: 좌표 조회 실패 시 가입을 완료하고 좌표는 null로 저장
    N->>N: 비밀번호 해시 생성
    opt PDF를 첨부한 경우
        N->>S: 비공개 버킷에 PDF 저장
    end
    N->>D: 회원·약국 주소·좌표와 PDF 키 저장 시도
    alt 가입 성공
        D-->>N: 생성된 회원
        N-->>F: 201 Created
        F-->>U: 가입 완료 안내와 로그인 화면
    else 이메일 중복
        D-->>N: 생성된 회원 없음
        opt PDF를 저장한 경우
            N->>S: 이번 요청에서 저장한 PDF 삭제
        end
        N-->>F: 409 Conflict
        F-->>U: 이미 가입된 이메일 안내
    end
```

사업자 정보가 일치하지 않으면 가입 화면에서 수정할 수 있습니다. [국세청 검증 흐름](nts-business-registration.md)과 [개설자 심사 설계](../pharmacy-registration-law.md)를 참고하세요.

## 가입 서류 저장

- 로컬 개발 백엔드는 시드니 리전의 비공개 Amazon S3 회원 서류 버킷에 원본 PDF를 저장합니다. PostgreSQL의 `members.business_document_key`에는 파일 키를 기록합니다. 2026-11-26 전환 시 NAS의 Garage 버킷과 해당 DB의 회원 서류 참조가 비어 있었으며, 테스트 PDF를 S3에 저장한 뒤 파일 내용이 원본과 일치하는 것을 확인했습니다. [백엔드 환경 변수 예시](../../backend/.env.example)
- `MEMBER_DOCUMENT_S3_REGION`과 `MEMBER_DOCUMENT_S3_BUCKET`을 지정하면 AWS SDK 기본 인증 체인을 사용합니다. EC2에서 사용하려면 인스턴스 실행 역할에 회원 서류 경로의 업로드와 가입 실패 시 정리에 필요한 삭제 권한을 부여합니다. 서류가 저장된 환경에서 버킷을 바꿀 때는 먼저 같은 객체 키로 원본을 이전합니다. [AWS SDK 인증 체인](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)
- 2026-11-26에 NAS에서 가입 서류용으로 사용하던 Garage 액세스 키를 폐기했습니다. 시드니의 `pharmacy-demo` EC2에도 같은 회원 서류 버킷을 연결했고, 인스턴스 실행 역할로 테스트 PDF 업로드와 정리를 확인했습니다.
- PDF 첨부는 선택입니다. 첨부한 경우 가입 제출 시 저장하고, 저장소 오류가 나면 가입을 중단합니다. 관리자 화면에서 원본을 열거나 약국개설등록증을 심사하는 기능은 설계 단계입니다.
- 샘플 PDF로 가입 후 원본과 다운로드 파일이 일치하는지 확인했습니다. 중복 가입 요청에서 추가 파일이 남지 않는 것과 익명 버킷 요청이 `403`으로 거절되는 것도 확인했습니다.

## 로컬 테스트 가입

백엔드 `.env`에서 `DEMO_SIGNUP_EMAIL=ocr-demo@example.test`를 설정하고 서버를 다시 시작합니다. 회원가입 화면에 [테스트용 PDF](../../backend/test/fixtures/business-registration-ocr-sample.pdf)를 올리고, 자동으로 읽은 등록번호 `000-00-00000`, 개업연월일 `2025-03-17`, 대표자 성명 `홍길동`을 확인합니다. 약국명·주소와 8자 이상 비밀번호를 입력하고 가입합니다.

국세청 대조 생략은 지정된 `@example.test` 이메일과 샘플의 세 항목이 모두 일치하는 개발 환경에서만 적용합니다. 운영 환경에서는 모든 가입 요청에 국세청 대조를 적용합니다. 이메일 중복 확인도 일반 가입과 동일하게 처리합니다.
