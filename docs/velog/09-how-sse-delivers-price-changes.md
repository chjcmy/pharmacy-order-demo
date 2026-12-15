# 온유 개발기 9편 · 서버는 가격이 바뀐 걸 어떻게 내 브라우저 탭에 보낼까?

<!--
제목 후보: SSE에서 서버는 어느 탭에 보내야 할지 어떻게 알까?
태그: #개발일지 #실시간알림 #약국발주 #SSE #NestJS #Redis #PostgreSQL
한 줄 소개: SSE가 탭에 도착하는 과정을 따라가고, 약국 발주 화면에 초기 단가와 변경된 단가를 보내는 흐름을 정리했다.
-->

SSE는 브라우저가 요청을 한 번 보내고, 서버가 **열어 둔 HTTP 응답으로 이벤트를 계속 보내는 방식**이다. 온유에서는 약국이 발주 화면을 열었을 때 현재 단가를 한 번 보여주고, 그 화면을 보는 동안 제약사가 단가를 바꾸면 새 단가를 전달하는 데 쓰기로 했다.

## 서버는 어떻게 내가 보고 있는 탭에 보낼까?

처음엔 서버가 어느 브라우저의 어느 탭인지 따로 알고 있어야 한다고 생각했다. 요청이 어디서 시작되는지 따라가 보니 이해가 됐다. 약국 탭에서 `EventSource`를 열면 그 탭에서 HTTP 요청이 시작된다. 서버는 해당 요청에 `Content-Type: text/event-stream`으로 응답하고, 응답을 열어 둔다.

온유에서는 브라우저가 Next.js에 접속한다. Next.js는 세션 쿠키에서 토큰을 읽어 NestJS에 전달하고, NestJS는 약국 계정을 확인한다. Next.js는 NestJS의 응답 본문인 `upstream.body`를 브라우저로 전달한다. 그러면 나중에 NestJS가 그 스트림에 쓴 단가가 처음 요청한 탭에 도착한다.

![약국 탭이 요청을 열고 Next.js를 거쳐 같은 HTTP 응답으로 가격 이벤트 두 건을 받는 그림](images/09-sse-http-stream.png)

SSE에서 데이터는 아래처럼 전송된다. 빈 줄이 나오면 브라우저가 이벤트 한 건으로 처리한다. 아래는 현재 프론트에서 듣는 `offer-price` 이벤트 이름과 데이터 형식을 쓴 예시다. [WHATWG HTML 표준의 Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)

```text
event: offer-price
data: {"offerId":"offer-123","unitPriceKrw":5500}

```

## 약국에 처음 보여줄 가격과, 바뀐 가격

처음 연결하거나 다시 연결한 약국에는 지금 단가가 필요하다. 그때는 요청한 `offerId`의 현재 단가를 Redis에서 읽는다. 키가 없거나 읽기에 실패하면 PostgreSQL에서 가져온다.

이미 연결된 약국에서 필요한 건 **방금 바뀐 가격**이다. 제약사가 단가를 바꾸면 PostgreSQL 저장 결과인 `priceUpdate`에 품목 ID와 새 단가가 이미 들어 있다. 그 결과를 발행해서 해당 품목을 구독 중인 연결에만 보낸다. Redis 갱신에 실패해도 PostgreSQL에 저장한 값을 보낼 수 있다. PostgreSQL 저장이 실패하면 가격 변경 이벤트를 발행하지 않는다.

![최초 연결과 재연결은 Redis 우선 조회, 실시간 변경은 PostgreSQL 저장 결과 발행으로 이어지는 워크플로](images/09-sse-price-workflow.png)

## 코드에서 확인한 것

현재 프론트는 `EventSource`를 열고 `offer-price`를 받으면 구독한 품목의 단가를 갱신한다. 백엔드 단가 수정 API는 수정한 한 건만 반환하고, Redis 갱신에서 예외가 발생해도 오류를 기록한 뒤 PostgreSQL 수정 결과를 돌려주는 것을 모의 테스트로 확인했다.

NestJS의 SSE 구독 서비스는 아직 준비 중이다. 다음에는 최초 연결의 Redis 조회와 기존 연결의 가격 변경 발행을 붙이고, 약국 탭을 열어 둔 채 제약사 화면에서 가격을 바꿔 실제로 이벤트가 도착하는지 확인할 예정이다.
