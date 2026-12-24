# 온유 Java 백엔드

Java 21과 Spring Boot로 기존 온유의 품목 검색과 결제 준비를 옮겼습니다. 기존 PostgreSQL 테이블과 API 계약을 사용합니다. Spring이 스키마를 생성하거나 변경하는 대신 NestJS의 마이그레이션으로 스키마를 준비합니다.

| Spring API | 기능 |
| --- | --- |
| `GET /catalog/drug-products` | 저장된 품목을 제품명, 주성분 또는 품목 코드로 검색하고 판매처 ID를 반환 |
| `POST /members/payment-prepare` | 기존 약국 세션 확인, 현재 가격 확인, 결제 요청 저장 및 포장 단위 재고 예약 |
| `GET /actuator/health` | 서비스와 DB 연결 상태 확인 |

포장 행은 `FOR UPDATE SKIP LOCKED`로 확보합니다. 같은 결제 키와 같은 입력으로 재시도하면 기존 예약을 반환합니다. 충분한 포장 행을 확보하지 못하면 결제 요청과 예약을 같은 트랜잭션에서 롤백합니다.

## 로컬 실행

1. 개발용 PostgreSQL을 띄우고 기존 `backend`의 `npm run db:migrate`로 스키마를 준비합니다. 실험에서는 운영 DB와 분리한 DB를 사용합니다.
2. 아래 예처럼 해당 개발 DB의 접속 정보를 설정한 뒤 Spring 서버를 실행합니다.

```sh
cd backend-spring
POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5432 \
POSTGRES_DB=onyu_spring POSTGRES_USER=onyu POSTGRES_PASSWORD='개발DB비밀번호' \
./mvnw spring-boot:run
```

```sh
curl http://localhost:4200/actuator/health
curl 'http://localhost:4200/catalog/drug-products'
```

## Next.js 연결

Next.js 실행 환경에 `ONYU_SPRING_ORIGIN=http://127.0.0.1:4200`을 설정하면 위 두 제품 API를 Spring으로 전달합니다. 기존 동작으로 실행하려면 이 환경 변수를 비워 둡니다.

혼합 실행에선 Spring과 NestJS를 **같은 개발 DB**에 연결해야 합니다. 세션 발급, 토스 테스트 결제 승인·환불, 주문 처리, Redis/SSE, 식약처 원격 검색 등 나머지 API는 기존 NestJS가 처리합니다. Spring에 저장된 결제 준비 요청과 예약은 기존 결제 승인에서 읽을 수 있는 스키마와 형식을 사용합니다.
