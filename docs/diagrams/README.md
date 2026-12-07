# 온유 발주 시각 자료

약국이 품목을 검색하고 단가를 확인한 뒤 발주하는 흐름을 다섯 장으로 정리했습니다. 각 그림에는 화면 동작, 데이터 관계, 요청이 처리되는 순서 중 하나를 담았습니다.

| 그림 | 설명 |
| --- | --- |
| [발주 ERD](onyu-order-erd.svg) | 허가 품목과 제품·공급처·판매 품목의 관계, 주문에 남기는 당시 단가, 재고 변경 이력 |
| [약국 발주 워크플로우](onyu-order-workflow.svg) | 제품명·주성분 검색, 식약처 검색과 판매처 등록 요청, 가격 확인부터 발주·입고까지 |
| [실시간 가격 갱신](onyu-price-sse.svg) | 브라우저·Next.js·NestJS의 연결 계약, 화면별 구독 범위, 지연된 재고 응답과 가격 이벤트 처리 |
| [발주 트랜잭션과 동시성](onyu-order-transaction.svg) | 같은 요청 키 재전송과 같은 판매 품목 동시 발주를 각각 어떤 잠금으로 처리하는지 설명 |
| [품목 탐색과 관리자 수요 집계](onyu-catalog-demand.svg) | 관심 기록과 등록 요청의 저장 기준과 품목별 약국 수 집계 |

## 확인한 범위

- **PostgreSQL 코드**에서 판매 품목 행 잠금, 가격 불일치 처리, 주문 저장과 재고 차감의 트랜잭션 경계를 확인했습니다. 동시 발주 HTTP 테스트는 메모리 SQLite 테스트 저장소에서 실행했습니다.
- **브라우저**에서 직접 확인한 가격 갱신은 모의 SSE를 사용했습니다. 실제 로컬 NestJS SSE 경로는 점검 당시 `404`였고, Redis 발행과 가격 변경 이력 저장은 설계 단계입니다.
- **결제**는 향후 연결 범위입니다. 발주 접수와 출고·도착 상태는 현재 거래 흐름으로 기록합니다.

최근 검증과 실행 방법은 [프론트 문서](../frontend.md), API 요청은 [발주 API](../api/orders.md), 발표 순서는 [3분 시연 자료](../onyu-interview-demo.md)에서 볼 수 있습니다.

## 그림 미리보기

<details>
<summary>발주 ERD</summary>

![제품·공급처부터 주문 당시 가격과 입고 재고까지](onyu-order-erd.svg)

</details>

<details>
<summary>약국 발주 워크플로우</summary>

![품목 검색부터 주문 접수와 약국 입고까지](onyu-order-workflow.svg)

</details>

<details>
<summary>실시간 가격 갱신</summary>

![SSE 구독과 늦은 재고 응답 처리](onyu-price-sse.svg)

</details>

<details>
<summary>발주 트랜잭션과 동시성</summary>

![요청 키 잠금과 판매 품목 행 잠금](onyu-order-transaction.svg)

</details>

<details>
<summary>품목 탐색과 관리자 수요 집계</summary>

![약국 선택 및 등록 요청부터 관리자 품목별 약국 수까지](onyu-catalog-demand.svg)

</details>
