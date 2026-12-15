# 온유 개발기 12편 · Redis는 연결됐는데 왜 저장이 실패했을까?

NAS에서 Redis 컨테이너가 실행 중인 걸 확인했다. 그런데 Mac에서 연결하면 `Connection refused`가 나왔다. 포트를 정리하니 이번에는 `NOAUTH`가 왔다. 연결 문제를 풀고 나서도 한 가지가 남았다. **이미 PostgreSQL에 저장한 단가를 Redis에 쓰지 못하면, 제약사 화면에 어떤 결과를 돌려줘야 할까?**

## Connection refused에서 PONG까지

맨 처음 확인한 건 Docker의 포트 바인딩이었다. NAS의 Redis 포트가 루프백에만 열려 있어서 같은 내부망의 Mac에서도 NAS 주소로 접속할 수 없었다. NAS의 루프백으로 전달하는 Tailscale 경로도 열어봤지만, 당시 Mac에서는 그 경로로 연결되지 않았다. 결국 Docker의 바인딩을 조정하고 내부망에서 접속하는 경로로 시연을 이어갔다.

이번에는 Redis가 `NOAUTH`를 돌려줬다. TCP 요청이 Redis까지 도달했으니, 이제 네트워크 확인을 멈추고 인증을 볼 수 있었다. 기존 ACL에서 사용자 이름은 확인했지만 재사용할 비밀번호를 찾지 못했고, 준비했던 인증도 실패했다. 기존 데이터 볼륨을 연결한 채 컨테이너를 교체하고 애플리케이션용 계정을 설정했다. 인증한 `PING`이 `PONG`을 반환하는 것과 `SET`으로 넣은 값을 `GET`으로 다시 읽는 것까지 확인했다. 마지막으로 Mac에서 띄운 NestJS에도 `REDIS_URL`을 주고 실제 프로세스가 Redis에 연결되는 걸 봤다.

```mermaid
flowchart TD
    A["Connection refused"] --> B["루프백 확인 · Tailscale 시도"]
    B --> C["Docker 바인딩 변경 · 내부망 연결"]
    C --> D["NOAUTH · Redis까지 도달"]
    D --> E["기존 볼륨 유지 · 앱 계정 설정"]
    E --> F["PONG · SET/GET · NestJS 연결 확인"]
```

## Redis에 뭘 저장할지도 다시 정했다

처음에는 `SET`에 `EX: 60 * 60`을 붙였다. 한 시간 동안 가격이 한 번도 바뀌지 않으면, 여전히 유효한 가격이 캐시에서 사라진다. 마지막으로 확인한 단가를 계속 들고 가기로 해서 만료 옵션을 뺐다. 키는 `offer-price:<offerId>`다. 같은 키에 `SET`을 하면 해당 판매 품목의 최신 값이 덮어써진다.

DB 결과는 `changedAt`이 `Date | null`이다. 이 값을 JSON으로 저장했다가 Redis에서 읽으니 시각이 문자열로 돌아왔다. DB 결과 타입을 그대로 쓰다가 `TS2322`를 만났다. 캐시에 쓰는 타입은 `newPrice`와 `changedAt: string | null`만 갖도록 뒀다. 저장할 때 `Date`를 JSON 시각 문자열로 바꾸고, 읽을 때도 그 두 필드를 돌려준다. 키가 없으면 `null`을 반환한다.

## `await`가 끝났는데 저장하지 않을 수도 있었다

`await client?.set(key, value)`라고 처음 썼을 때는 `await`가 끝나면 저장된 줄 알았다. `client`가 없으면 `?.`가 호출 자체를 건너뛴다. `client.isReady`를 바로 읽으니 이번에는 TypeScript가 `TS18047`로 `null` 가능성을 지적했다. 지금은 로컬 변수에 클라이언트를 담고 `client?.isReady`가 참인지 검사한 뒤 같은 객체로 `SET`한다.

이 과정에서 `priceCache`를 필드에 타입으로만 선언해 `TS2564`도 만났다. 생성자에서 주입받도록 옮기고 `InventoryModule`에 `OfferPriceCache`를 등록했다. 이 모듈이 가져오는 `RedisModule`에서 `RedisConnection`을 제공한다. 필드에 타입을 쓰는 작업과 NestJS가 그 객체를 만들어 넣는 작업이 어디서 갈리는지도 이때 이해했다.

저장에 실패하면 처음엔 `false`를 돌려주려고 했다. 그 경우 호출자는 반환값을 매번 확인하고, Redis 명령 자체가 예외를 던지는 경우도 따로 처리해야 한다. 저장된 값을 다시 쓸 일이 없어서 반환 타입을 `Promise<void>`로 정리했다. 준비되지 않은 상태와 실제 `SET` 실패는 둘 다 예외로 전달한다.

여기서 실수가 하나 더 나왔다. 기존 `save()`를 `try` 밖에 둔 채 안에도 같은 호출을 넣었다. 모의 테스트에서 성공하면 두 번 저장했고, 첫 저장이 실패하면 `catch`에 들어가기 전에 요청이 끝났다. 호출을 `try` 안의 한 번으로 정리하고, Redis 실패 때 서비스 로그에 판매 품목 ID와 원인을 남겼다.

## 캐시가 실패했을 때 화면에는 무슨 가격을 보낼까?

처음 그린 흐름에서는 Redis에 쓴 값을 다시 읽어서 SSE로 보냈다. 한때는 캐시 쓰기에 실패하면 진행 중인 SSE도 PostgreSQL을 조회하도록 생각했다. 서비스가 이미 받아 온 `priceUpdate`를 보니 단가와 시각이 있었다. 기존 구독자에게는 이 값을 사용하면 된다. 그래서 지금은 DB 수정이 성공한 뒤 캐시 갱신을 시도하고, 캐시가 실패해도 단가가 실제로 달라졌으면 해당 품목을 구독하던 화면에 보낸다.

```mermaid
sequenceDiagram
    participant C as 제약사
    participant N as NestJS 단가 서비스
    participant P as PostgreSQL
    participant R as Redis
    participant S as 기존 약국 SSE 구독
    C->>N: 판매 품목 단가 수정 요청
    N->>P: 단가와 변경 시각 수정
    alt PostgreSQL 수정 실패
        P-->>N: 오류
        N-->>C: 수정 실패 응답
    else PostgreSQL 수정 성공
        P-->>N: 이전 단가와 새 단가와 변경 시각
        N->>R: 최신 단가 캐시 저장 1회 시도
        alt 캐시 저장 성공
            R-->>N: 저장 완료
        else 연결이 준비되지 않았거나 SET 실패
            N->>N: 판매 품목 ID와 Redis 오류 기록
        end
        opt 이전 단가와 새 단가가 다름
            N-->>S: 확정된 새 단가 발행
        end
        N-->>C: 단가 수정 결과 응답
    end
```

최초 연결이나 재연결에는 직전에 끝난 수정의 `priceUpdate`가 없다. 이때는 Redis에 있는 최신 단가를 먼저 읽고, 키가 없거나 읽기에 실패하면 PostgreSQL을 조회하는 흐름으로 정했다. 캐시 `get()`은 모의 Redis로 검증했고, 이 경로를 SSE 구독에 연결하는 작업이 남았다.

## 테스트에서 본 것과 시연에서 본 것

모의 테스트에서는 정상 저장이 한 번만 실행되는지, Redis 미연결과 `SET` 예외에도 DB 수정 결과가 반환되는지, PostgreSQL 수정이 실패하면 예외가 그대로 전달되는지를 확인했다. Redis만 실패하는 경우 기존 SSE 연결에 가격 이벤트가 도착하는 것도 모의 HTTP 테스트로 확인했다.

![PostgreSQL과 Redis 실제 조회 결과](https://velog.velcdn.com/images/chjcmy/post/dcb4f9a9-59cc-4e08-b90a-0a54a764e80b/image.png)

실제 로컬 시연이 끝난 뒤 조회한 현재 단가는 두 저장소 모두 **4,900원**이었다. PostgreSQL에서 본 **16시 16분 55초 KST**와 Redis에서 읽은 UTC 시각은 같은 변경을 가리킨다. 13편에서는 이미 열어 둔 약국 화면이 이 가격을 받는 과정까지 이어서 본다.
