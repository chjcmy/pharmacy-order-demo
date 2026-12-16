---
title: "온유 개발기 14편 · 마지막 1포장을 두 약국이 결제하려 할 때"
tags: [재고관리, 동시성, 결제, PostgreSQL, Redis, NestJS]
description: "온유에서 판매 품목의 재고를 포장 단위로 나누고, 결제 전에 필요한 수량을 확보하는 흐름을 설계했다."
---

![포장 하나씩 칸에 담긴 재고를 표현한 표지](covers/14-cover.png)

온유의 공급처 재고는 판매 품목마다 `stock` 숫자 하나로 관리한다. 결제 준비에서는 단가와 수량을 확인하고, 토스 승인 뒤 발주가 접수될 때 재고를 차감한다. 이 사이에 두 약국이 마지막 1포장을 보고 결제를 시작하면 둘 다 준비 단계를 통과할 수 있다. 뒤늦게 재고가 부족해진 주문은 발주가 실패하고 승인된 결제를 취소하게 된다.

그래서 결제를 시작할 때 필요한 포장을 먼저 확보하는 방향을 잡았다. 수량 한 칸에 재고를 모아 두던 구조에 **포장 하나를 나타내는 재고 행**을 추가했다.

## ERD — 3포장을 추가하면 재고 행 3개

공급처가 3포장을 추가하면 같은 `offer_id`를 가진 재고 행 3개를 만든다. 포장 단위 행의 결제 ID가 비어 있으면 가용하고, 값이 있으면 해당 결제 요청이 확보한 행이다. 상품명이나 단가처럼 판매 품목에 속하는 정보는 판매 품목에 둔다.

```mermaid
erDiagram
    SUPPLIER_OFFERS ||--o{ SUPPLIER_OFFER_STOCK_UNITS : "포장 단위"
    ORDER_PAYMENTS o|--o{ SUPPLIER_OFFER_STOCK_UNITS : "결제 전 예약"
    SUPPLIER_OFFERS {
        text id PK
        integer stock
    }
    SUPPLIER_OFFER_STOCK_UNITS {
        text offer_id PK,FK
        bigint unit_id PK
        uuid reserved_by_payment_id FK
    }
    ORDER_PAYMENTS {
        uuid id PK
        text status
    }
```

## 워크플로우 — 재고 추가는 PostgreSQL부터

단가 변경 때 잡았던 순서를 재고에도 적용하려고 한다. PostgreSQL에서 재고 행과 변경 이력을 저장하고 커밋한 뒤, Redis에는 화면 조회에 사용할 발주 가능 수량을 반영한다. 최종 수량을 확보할 수 있는지는 PostgreSQL에서 판단한다.

```mermaid
flowchart TD
    A["공급처가 3포장 추가"] --> B["PostgreSQL 트랜잭션: 재고 행 3개와 변경 이력 저장"]
    B --> C{"커밋 성공?"}
    C -- "실패" --> D["추가 실패 응답"]
    C -- "성공" --> E["Redis의 발주 가능 수량 갱신 시도"]
    E --> F{"갱신 성공?"}
    F -- "성공" --> G["추가 성공 응답"]
    F -- "실패" --> H["추가 성공 응답 · 캐시 복구 필요"]
```

커밋한 뒤 캐시를 갱신하다 실패해도 재고 추가는 성공이다. 다만 이전 캐시값을 얼마나 오래 보여줄 수 있는지, 동시 변경에서 예전 수량이 최신 값을 덮지 않게 어떻게 막을지는 캐시를 연결할 때 검증해야 한다.

## 시퀀스 다이어그램 — 3포장 요청에 2포장만 잡힌다면

포장을 행으로 나눠도 요청 수량을 모두 확보했는지는 따로 확인해야 한다. 3포장을 요청했다면 3포장 모두 예약됐을 때 결제 단계로 넘어간다. 2포장만 잡혔다면 그 2포장도 그대로 남겨 두지 않고 트랜잭션을 되돌리는 방향이다.

```mermaid
sequenceDiagram
    participant P as 약국
    participant N as NestJS
    participant D as PostgreSQL
    P->>N: 3포장 결제 준비 요청
    N->>D: 결제 요청 생성 및 가용 포장 3개 예약 시도
    alt 3포장 모두 확보
        D-->>N: 예약 커밋
        N-->>P: 결제 진행 안내
    else 3포장 미만 확보
        D-->>N: 예약 시도 롤백
        N-->>P: 수량을 다시 확인해 달라고 안내
    end
```

## 어디까지 했나

개발 DB에 재고 단위 테이블을 적용했다. 테스트 트랜잭션에서 판매 품목 3개의 재고 22포장을 행 22개로 펼쳐 품목별 합계가 같은지 확인한 뒤 롤백했다. 실제 재고 추가 API와 결제는 아직 기존 수량 열을 사용한다.

다음으로 공급처의 재고 추가 API를 새 테이블에 연결하고, 두 결제 요청이 같은 포장을 예약하려 할 때 한쪽에만 배정되는지 확인할 예정이다. 결제가 완료되지 않았을 때 예약을 풀어주는 기준도 그 흐름에서 정한다.

재고 예약에 쓰는 행을 쪼개는 아이디어는 Shopify의 사례를 참고했다. [Shopify Engineering의 재고 예약 사례](https://shopify.engineering/scaling-inventory-reservations)
