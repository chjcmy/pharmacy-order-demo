# 온유 단가 변경 알림 개발 회고

## 처음 아이디어는 발주 전에 새 가격을 알려주는 것이었다

약국이 새 발주 화면에서 포장당 단가를 보고 수량을 고르는 사이, 제약사가 그 단가를 바꿀 수 있다. 처음에는 **가격이 바뀐 걸 발주 버튼을 누르기 전에 알려주고 싶다**는 생각에서 출발했다. 알림에도 바뀌었다는 문구와 함께 **새 단가 자체**를 담아, 화면에서 새 단가와 총액을 보고 계속 발주할지 판단할 수 있게 하자는 아이디어였다.

처음 생각한 방법은 브라우저가 10초마다 가격을 조회하는 것이었다. 화면 1,000개가 열려 있다면 가격이 한 번도 바뀌지 않아도 분당 6,000번 조회한다는 계산이 나왔다. 그래서 브라우저가 구독을 한 번 요청하고 가격이 바뀔 때 서버가 열린 응답으로 새 단가를 보내는 SSE를 선택했다. 발주를 실제로 요청하는 순간의 단가는 기존대로 서버가 확인한다. [처음 그린 가격 알림 설계](../velog/05-live-offer-price-sse.md)

**처음 정한 SSE 흐름은 PostgreSQL에 새 단가 저장 → Redis에 같은 단가 저장 → Redis에서 저장한 단가를 읽어 SSE로 전송 → 약국 화면 갱신**이었다. 제약사가 가격을 바꾸면 PostgreSQL에 먼저 반영하고, Redis에 들어간 최신 가격을 약국 화면에 보여주기로 했다.

### 최초 설계 워크플로

```mermaid
flowchart TD
    A["약국이 발주 화면에서 해당 품목을 SSE로 구독"] --> B["NestJS가 구독 연결을 열어 둠"]
    C["제약사가 포장당 단가를 변경"] --> D["PostgreSQL에 새 단가 저장"]
    D --> E{"PostgreSQL 저장 성공?"}
    E -->|실패| F["수정 실패 응답 · 가격 알림 없음"]
    E -->|성공| G["Redis에 새 단가 저장"]
    G --> H["Redis에서 방금 저장한 단가 조회"]
    H --> I["구독 중인 약국에 새 단가를 SSE로 전송"]
    B --> I
    I --> J["약국 화면에서 포장당 단가 갱신"]
```

### 수정 후 워크플로

```mermaid
flowchart TD
    subgraph LIVE["가격이 바뀔 때 · 화면 시연 확인"]
        A["제약사가 포장당 단가 수정"] --> B{"PostgreSQL 저장 성공?"}
        B -->|실패| C["수정 실패 응답 · 가격 알림 없음"]
        B -->|성공| D["PostgreSQL 수정 결과를 받아 Redis 갱신 시도"]
        D --> E{"Redis 갱신 성공?"}
        E -->|성공| F{"이전 단가와 새 단가가 다른가?"}
        E -->|실패| G["Redis 오류 기록"]
        G --> F
        F -->|같음| H["수정 결과 응답 · 가격 알림 없음"]
        F -->|다름| I["PostgreSQL 수정 결과로 가격 변경 이벤트 발행"]
        I --> J["해당 품목을 구독 중인 약국에 SSE로 새 단가 전송"]
    end

    subgraph INITIAL["최초 연결·재연결 · SSE 연결 예정"]
        K["약국이 품목을 구독"] --> L{"Redis에서 최신 단가를 읽었나?"}
        L -->|성공| M["Redis의 현재 단가 사용"]
        L -->|키 없음·조회 실패| N["PostgreSQL에서 현재 단가 조회"]
        M --> O["연결을 요청한 약국에 현재 단가 전송"]
        N --> O
    end
```

## 새 가격을 알리는 것에서 변경 시각을 남기는 것으로

초기 설계를 글로 정리했을 때, 약국 화면에 표시됐던 조건과 가격도 분쟁에 대비해 기록하느냐는 질문을 받았다. 그 질문을 받고 **현재 가격을 알려주는 일**과 **가격이 언제 바뀌었는지 나중에 설명하는 일**을 각각 생각하게 됐다. Redis에는 최신 단가를 두고, PostgreSQL에는 변경 시각과 변경 전후 가격을 남기기로 했다. 주문 당시 화면의 조건을 어떻게 보존할지도 후속 설계로 남겼다. [가격 변경 이력을 고려하게 된 계기](../velog/06-search-and-price-history.md)

## SSE 이벤트는 어떻게 그 탭에 도착하나

처음에는 서버가 어떤 브라우저 탭에 보내야 하는지 따로 알아야 한다고 생각했다. 각 탭의 `EventSource`가 요청을 시작한다는 점을 따라가니 이해가 됐다. 서버가 그 요청에 대한 `text/event-stream` 응답을 열어 두고 가격을 쓰면, 해당 탭에서 그 이벤트를 받는다. Next.js는 브라우저의 세션 쿠키를 읽어 NestJS에 인증 정보를 전달하고, NestJS 응답의 `upstream.body`를 브라우저로 전달한다. [SSE 연결 그림](../velog/images/09-sse-http-stream.png)

Next.js의 `fetch()`에서는 브라우저 요청이 취소되거나 NestJS에서 응답을 시작하기까지 시간이 너무 오래 걸리면 연결을 종료할 수 있게 두 신호를 `AbortSignal.any()`로 묶었다. 응답 시작 타이머는 NestJS의 응답을 받은 뒤 해제하고, 이후에는 응답 본문을 스트림으로 전달한다. 그래서 가격이 두 번 바뀌면 같은 SSE 응답에서 이벤트를 두 번 받을 수 있다.

컨트롤러를 처음 작성할 때 `@Header("authorization", ...)`를 클래스 필드에 붙여 타입 검사에서 `TS1240`이 났다. 실행된 빌드에서도 데코레이터에 메서드 설명자가 없어 서버가 시작하지 못했다. `@Header`는 메서드의 **응답 헤더를 설정**하는 데코레이터였다. 약국의 인증 값은 메서드 매개변수의 `@Headers("authorization")`로 요청에서 읽도록 정리했다. [가격 구독 컨트롤러](../../backend/src/inventory/company-offer-prices/presentation/company-offer-prices.controller.ts)

## 단가 수정 API에서 전체 목록 조회를 뺐다

처음에는 제약사가 품목 하나의 단가를 고쳐도 `companyInventories()`로 그 제약사의 전체 판매 목록을 다시 읽어서 반환했다. 단가 수정에서 필요한 응답을 따져보니, 제약사 화면은 바뀐 한 행의 ID와 가격만으로 갱신할 수 있었다.

PostgreSQL의 `UPDATE … RETURNING`으로 이전 단가 `previousPrice`, 새 단가 `newPrice`, 저장한 변경 시각 `changedAt`을 받는다. 서비스에서는 이전 단가와 새 단가를 비교해 실제로 달라졌을 때만 이벤트를 발행한다. HTTP 응답엔 `{ offerId, newPrice, changedAt }`를 보내고, Next.js 제약사 화면은 `offerId`가 일치하는 행을 갱신한다. [단가 수정 API](../api/suppliers.md#post-memberscompany-offer-price) · [레포지토리](../../backend/src/inventory/persistence/postgres-inventory.repository.ts)

이 단계에서 실제로 막혔던 부분을 기록한다.

| 증상 | 원인과 해결 |
| --- | --- |
| 단가를 바꿔도 변경 시각이 갱신되지 않음 | `RETURNING NEW.price_changed_at`은 행에 저장된 시각을 읽는다. 처음 `SET`에는 단가 갱신만 있었다. 단가가 달라졌을 때 변경 시각도 같은 `UPDATE`에서 갱신하도록 넣었다. |
| SQL에 `$4`를 넣었는데 호출 배열에는 값이 세 개뿐이었음 | PostgreSQL 위치 매개변수는 배열 순서에 맞춰 받는다. `changedAt`을 네 번째 값으로 넘겨 SQL과 맞췄다. |
| `Cannot find name 'CompanyOfferPrice'`가 발생함 | 결과 타입 이름은 `CompanyOfferPriceResult`였다. `await` 결과에 그 타입을 쓰고, 레포지토리에서 읽은 행에 `offerId`를 붙여 반환하는 구조를 이해했다. |
| `const items;`에서 타입 검사가 실패함 | `const`는 선언하면서 값을 넣어야 한다. 처음에는 선언과 대입을 한 줄로 합쳤고, 응답 범위를 한 품목으로 줄이면서 목록 재조회 자체를 뺐다. 두 프론트의 응답 처리도 맞췄다. |

## Redis 연결과 실패 처리를 정리했다

NAS Redis가 처음에는 루프백 주소에만 열려 있어 맥에서 접속할 수 없었다. Docker 포트 바인딩을 바꾸고, 내부망에서 TCP 연결을 확인했다. 그다음 인증이 필요한 응답과 비밀번호 인증 후의 `PONG`을 구분해 확인했다. 로컬 NestJS에는 `REDIS_URL`로 연결 정보를 주고, 실제 NestJS 프로세스가 NAS Redis에 연결된 것도 확인했다.

처음에는 Tailscale로 NAS의 루프백 포트에 전달하는 경로도 열어봤다. 당시 맥에서 그 주소로 연결되지 않아, 시연은 NAS 내부망에서 접속하는 경로로 검증했다. 포트를 열고 나서는 Redis가 `NOAUTH`를 응답했다. 그제야 TCP 연결과 Redis 계정 인증을 별개로 확인할 수 있었다. 기존 ACL에서 사용자 이름은 확인했지만 재사용할 원문 비밀번호를 찾지 못했고, 그 계정의 인증 시도도 실패했다. 기존 데이터 볼륨을 연결한 채 컨테이너를 교체하고 새 Redis 계정을 설정한 뒤, 인증된 `PING`과 `SET`·`GET`으로 연결을 검증했다.

Redis에는 `offer-price:<offerId>` 키에 최신 단가와 변경 시각만 저장한다. 값을 JSON으로 저장하므로 Redis에서 읽은 변경 시각은 문자열이다. DB 수정 결과의 `Date | null`과 Redis에서 읽는 `string | null`을 별도 타입으로 표현했다. `get()`은 키가 없으면 `null`을 반환한다. [가격 캐시 코드](../../backend/src/inventory/company-offer-prices/integrations/offer-price-cache.ts)

캐시 저장의 실패를 처음엔 `false`로 표시했지만, 호출부에서 그 값을 읽어야 실패를 알 수 있었고 `SET` 예외는 따로 처리해야 했다. 저장 메서드가 성공하면 `Promise<void>`로 끝내고, 실패하면 예외를 던지도록 정리했다. 가격 수정 서비스는 Redis 호출 한 번만 `try/catch`로 감싼다. PostgreSQL 저장이 끝난 뒤 Redis만 실패하면 품목 ID와 원인을 로그에 남기고, 저장된 가격으로 SSE 발행을 이어간다. PostgreSQL 저장이 실패한 요청은 발행까지 도달하지 않는다. [가격 수정 서비스](../../backend/src/inventory/company-offer-prices/application/company-offer-price.service.ts)

| 증상 또는 처음 선택 | 원인과 해결 |
| --- | --- |
| `client?.set(...)`가 성공처럼 끝났는데 저장이 생략될 수 있었음 | 클라이언트가 `null`이면 옵셔널 체이닝이 호출을 건너뛴다. `client.isReady`를 바로 읽었을 때는 `TS18047`이 났다. `client?.isReady`로 확인하고, 준비된 같은 `client`로 `SET`하도록 고쳤다. |
| `SET`에 1시간 만료를 붙였음 | 단가 변경이 없으면 최신 단가가 캐시에서 사라진다. 테스트에서 논의한 요구에 맞춰 만료 옵션을 뺐다. |
| `try/catch`를 붙였는데 Redis가 실패하면 수정 결과가 반환되지 않았음 | `save()` 호출이 `try` 밖과 안에 하나씩 남아 있었다. 모의 테스트에서 성공 시 두 번 저장하고 첫 호출 실패 시 `catch`에 도달하지 않는 것을 확인했다. 호출을 `try` 안 한 번으로 정리했다. |
| `priceCache`에 `TS2564`가 발생함 | 클래스 필드로 타입만 써 두고 객체를 받지 않았다. 생성자의 `private readonly` 매개변수로 옮기고 `InventoryModule.providers`에 `OfferPriceCache`를 등록했다. `RedisModule`은 캐시가 쓰는 `RedisConnection`을 제공한다. |
| 캐시를 읽었을 때 `changedAt`에서 `TS2322`가 발생함 | JSON을 파싱한 값의 시간은 문자열인데 반환 타입은 `Date`를 기대했다. 타입 단언만 붙이는 대신 두 타입을 분리하고 읽을 때는 `newPrice`, `changedAt` 두 필드만 반환하도록 고쳤다. |

## Redis에서 가격을 다시 읽는 시점을 정했다

처음 정한 흐름대로라면 기존 구독자에게도 Redis에 갱신한 단가를 다시 읽어서 보낸다. 가격 수정 코드를 따라가 보니 PostgreSQL이 반환한 `priceUpdate`에 이미 새 단가가 있었다. 같은 값을 Redis에서 한 번 더 읽으면 조회가 늘어나고, PostgreSQL 저장이 성공했는데도 Redis 장애 때문에 알림을 보내기 어려워진다. 그래서 구현을 진행하며 **가격이 바뀌는 순간에는 Redis에 최신 값을 저장하고, 기존 구독자에게는 PostgreSQL이 반환한 새 단가를 발행**하는 흐름으로 바꿨다.

중간에는 Redis 저장 실패를 SSE 서비스에 알리고, 기존 구독에 대해서도 PostgreSQL을 다시 조회하는 순서도를 만들었다. 다시 검토하면서 그 분기를 없앴다. 기존 구독에 보낼 단가는 수정 쿼리의 결과에 있었고, PostgreSQL 대체 조회가 필요한 곳은 **새 연결에 보낼 초기 단가를 Redis에서 읽지 못했을 때**였다.

**약국이 처음 연결하거나 재연결할 때는 Redis에서 현재 단가를 읽는 흐름**으로 정했다. 연결하기 전에 바뀐 가격은 새 구독이 시작될 때 다시 전달되지 않으므로, 요청한 품목의 최신 단가를 먼저 보내야 한다. 그때 `OfferPriceCache.get(offerId)`를 호출하고, 캐시에 값이 없거나 Redis 읽기에 실패하면 PostgreSQL에서 조회하는 계획이다. `get()`은 모의 Redis로 검증했고, SSE 구독 시 호출하는 부분은 아직 연결 전이다. [단가 알림 워크플로](../velog/images/09-sse-price-workflow.png)

## 이미 열린 SSE 연결에 해당 품목만 보냈다

`OfferPriceStreamService` 안에 RxJS `Subject`를 두었다. 가격 수정 서비스가 `publish(priceUpdate)`를 호출하면 `Subject.next()`가 이벤트를 현재 구독자들에게 전달한다. 각 구독은 연결할 때 받은 품목 목록을 갖고 있으며, `filter`가 이벤트의 `offerId`를 확인한다. 조건을 통과한 값은 `map`에서 `offer-price` 이벤트와 `{ offerId, unitPriceKrw }` 데이터로 변환한다. NestJS의 `@Sse`는 이 스트림을 열려 있는 HTTP 응답으로 전송한다. [SSE 서비스](../../backend/src/inventory/company-offer-prices/application/offer-price-stream.service.ts)

처음엔 `Subject<CompanyOfferPriceResult>`를 선언하면 가격 변경을 어떻게 알아내는지가 헷갈렸다. 타입 매개변수는 받을 값의 모양을 정한다. 실제 변경은 서비스에서 가격을 비교한 뒤 `next()`로 넣는다. Redux의 발행·구독과 비슷하게 이해했고, RabbitMQ와 비교하며 이 `Subject`의 전달 범위는 같은 NestJS 프로세스라는 점을 확인했다.

| 증상 | 원인과 해결 |
| --- | --- |
| 정상적인 `offerIds`도 구독에서 거절됨 | 프론트는 `id1,id2` 문자열을 보내는데 서비스는 `Array.isArray()`로 검사했다. 문자열을 확인한 뒤 쉼표로 나누고, 공백·빈 값을 빼고 나서도 ID가 하나는 남는지 검사했다. 잘못된 입력에 일반 `Error` 대신 `BadRequestException`을 써서 HTTP 400으로 응답했다. |
| `offerId.includes(priceUpdate.offerId)`에서 `priceUpdate`를 찾지 못함 | 이벤트는 `subscribe()` 실행 순간에 준비된 지역 변수가 아니었다. `filter` 콜백의 매개변수로 받아 비교하도록 옮겼다. |
| `map({ type, data })`에서 함수 타입 오류가 남 | RxJS `map`은 변환 함수를 받는다. `priceUpdate`를 받은 콜백이 SSE 메시지 객체를 반환하도록 바꿨다. |
| 타입 검사가 통과했는데 SSE 요청은 여전히 501 | 스트림을 만들고도 마지막에 `NotImplementedException`을 던지는 코드가 남아 있었다. 변환된 `Observable`을 반환하고 모의 NestJS HTTP 연결 두 개를 열어 각자 구독한 품목의 이벤트만 받는지 확인했다. |

### 실제 구현한 가격 변경 워크플로

```mermaid
sequenceDiagram
    participant P as 약국 탭
    participant N as Next.js
    participant A as NestJS
    participant D as PostgreSQL
    participant R as Redis
    participant C as 제약사
    P->>N: 판매 품목 가격 구독
    N->>A: SSE 요청과 약국 인증 전달
    A-->>N: SSE 응답 스트림 열기
    N-->>P: 응답 본문을 전달하고 연결 유지
    C->>A: 판매 품목 단가 수정
    A->>D: 새 단가와 변경 시각 저장
    D-->>A: 이전 단가와 새 단가 반환
    A->>R: 최신 단가 갱신 시도
    Note over A,R: Redis 갱신 실패는 로그에 기록
    A->>A: 단가가 다르면 Subject에 발행
    A-->>N: 해당 품목의 SSE 이벤트 쓰기
    N-->>P: 열려 있는 응답으로 새 단가 전송
```

## 어디까지 검증했나

2026년 12월 4일 시연에 사용한 판매 품목은 진양제약의 **로수바틴정20밀리그램(로수바스타틴칼슘) 30정/병**이다. 식약처 품목코드는 `201000993`이고, 온유에서 가격을 수정하고 SSE를 구독할 때 쓴 판매 품목 ID는 `ca791dad-5341-4148-a7d9-4f964ac3ff7d`다. 기본 제약사 테스트 로그인은 동화약품에 연결돼 있어서 해당 품목을 수정할 수 없었다. 진양제약 임시 시연 계정을 만들고 실제 판매처 API로 수정 요청을 보내 해결했다. 시연 뒤 임시 계정을 정리했다. 별도로 연 약국 테스트 세션에서 SSE 응답을 확인했고, 처음부터 보고 있던 약국 탭에서도 가격이 갱신되는 걸 직접 확인했다.

| 검증 | 확인한 내용 |
| --- | --- |
| 타입 검사 및 백엔드 테스트 | 백엔드 빌드, 두 프론트의 타입 검사, 기존 백엔드 테스트 12개 통과 |
| 모의 NestJS HTTP 테스트 | 다른 품목을 보는 두 SSE 연결에 각자 구독한 단가만 도착했다. 같은 가격을 저장하거나 PostgreSQL이 수정을 거절한 경우는 이벤트가 없었고, Redis 저장만 실패한 경우에는 수정 결과가 전달됐다. |
| 로컬 실제 시연 | 진양제약의 로수바틴정20밀리그램 30정/병을 판매처에서 **4,800원 → 4,900원**으로 변경했다. Next.js를 통한 별도 SSE 연결에서 4,900원 이벤트를 수신했고, 미리 열어 둔 약국 화면에서도 단가가 바뀌는 것을 확인했다. |
| 저장된 값 확인 | PostgreSQL 현재 단가와 Redis 최신 단가가 **4,900원**으로 일치했다. 변경 시각은 **2026-12-04 16:16:55 KST**였다. 해당 품목의 단가 변경 이력 테이블은 **0건**이었다. |

시연에서 확인한 것은 **이미 연결된 약국의 실시간 가격 갱신**이다. 캐시 `get()`은 작성했지만, 최초 연결·재연결에서 Redis를 먼저 조회하고 값이 없거나 실패하면 PostgreSQL을 읽는 흐름은 SSE에 붙이기 전이다. 단가 변경 이력도 테이블을 준비한 상태여서, 이전 단가와 새 단가를 현재 단가 수정과 같은 트랜잭션으로 저장하는 작업이 남았다. [설계와 시연 기록](../database.md#가격-구독의-redis-장애-대응-설계)

구현 중에 이해한 SSE 연결 방식은 연결 그림과 가격 워크플로를 만들어 온유 개발기 9편에 기록했다. 당시 글은 실행 중인 코드와 설계 단계를 구분했고, 이 문서에는 그 뒤에 직접 확인한 로컬 시연 결과까지 이어서 남겼다. [온유 개발기 9편 원고](../velog/09-how-sse-delivers-price-changes.md)
