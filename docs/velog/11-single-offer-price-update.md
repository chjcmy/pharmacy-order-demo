# 온유 개발기 11편 · 단가 하나 바꾸는데 전체 목록을 다시 읽고 있었다

제약사 화면에서 포장당 단가를 하나 고치고 코드를 따라가 봤다. 저장은 한 행에서 끝나는데, 그 다음에 `companyInventories(companyId)`로 판매 품목 전체를 다시 읽고 있었다. 처음엔 그 목록을 `items`에 담아서 돌려주려고 했다. 그런데 화면이 당장 알아야 하는 건 **어느 품목이 얼마로 바뀌었는지**였다. 응답을 수정한 품목 한 건으로 줄이고, 화면에서 해당 행만 갱신했다.

## 먼저 품목 ID의 의미부터 정리했다

“공급처가 여러 곳이면 `offerId` 하나로 구분할 수 있나?” 처음엔 여기서 막혔다. `offerId`는 의약품 자체의 코드가 아니라 **특정 공급처가 올린 판매 품목의 ID**다. 여러 공급처가 같은 제품을 판매해도 각 판매 품목에는 별도의 ID가 붙는다.

제약사 화면은 `offerId`와 `unitPriceKrw`만 보낸다. 서버는 세션에서 `companyId`를 얻고 입력을 검증한 다음, 세 값을 `CompanyOfferPriceInput` 객체로 묶어 서비스에 넘긴다. 레포지토리는 해당 판매 품목이 로그인한 제약사의 공급처 소속인지 `UPDATE`의 조건으로 확인한다. 조건을 통과한 행이 없으면 404를 반환한다.

```mermaid
flowchart TD
    A["제약사 화면에서 판매 품목 한 건의 단가 입력"] --> B["컨트롤러에서 요청 검증 및 세션의 제약사 ID 확인"]
    B --> C["서비스에 CompanyOfferPriceInput 전달"]
    C --> D["레포지토리에서 제약사 소유 조건으로 UPDATE"]
    D --> E{"수정 결과가 있는가?"}
    E -->|없음| F["404 응답"]
    E -->|있음| G["이전 단가와 새 단가 및 저장된 시각 반환"]
    G --> H["서비스에서 변경 여부 확인"]
    H --> I["API 응답에서 품목 ID와 새 단가 및 변경 시각 반환"]
    I --> J["제약사 화면에서 해당 행 갱신"]
```

## 시각을 반환하는 것과 시각을 저장하는 일

가격이 바뀐 경우에만 변경을 남기고 싶었다. 그러려면 이전 단가와 새 단가가 모두 필요했다. `UPDATE … RETURNING`의 `OLD.unit_price_krw`와 `NEW.unit_price_krw`로 한 문장에서 두 값을 받아왔다.

처음에는 `RETURNING NEW.price_changed_at`만 넣으면 수정 시각까지 따라오는 줄 알았다. 실제로는 그 컬럼에 저장돼 있던 값이 돌아왔다. 단가가 바뀔 때 `SET`에서 `price_changed_at`도 함께 갱신하게 했다. 여기서 시각을 받는 `$4`만 SQL에 추가하고 실행 인자에는 세 개만 넘기는 실수도 했다. 레포지토리에서 `new Date()`로 시각을 만들고 네 번째 인자로 넘기면서 두 부분을 맞췄다.

타입에서도 한 번 막혔다. `CompanyOfferPrice`를 썼더니 이름을 찾지 못했다. 현재 코드에서 요청은 `CompanyOfferPriceInput`, 서비스 내부의 수정 결과는 `CompanyOfferPriceResult`로 나뉜다. 이 결과에는 변경을 판단할 때 필요한 `previousPrice`가 들어 있다. HTTP 응답 DTO는 화면이 사용할 `offerId`, `newPrice`, `changedAt`만 골라낸다. 같은 단가를 다시 보내면 기존 변경 시각을 유지하고 SSE 가격 변경 이벤트도 보내지 않는다.

전체 목록을 돌려주던 중간 버전에서는 `const items;`로 선언하고 나중에 할당하려다 타입 검사에 걸렸다. 선언과 할당을 합치면 그 오류는 없어지지만, 이 API에서 목록을 왜 읽는지 다시 생각해 보니 조회 자체를 뺄 수 있었다. 화면은 이미 가지고 있는 목록을 돌면서 `offerId`가 일치하는 한 행의 가격만 바꾼다.

## 현재 단가와 가격 이력은 어디에 들어갈까

`supplier_offers`에는 현재 단가와 마지막 단가 변경 시각이 있다. `supplier_offer_price_history`는 한 판매 품목에 여러 변경 기록을 붙일 수 있는 구조다. 나중에 “이 품목이 몇 시에 얼마에서 얼마로 바뀌었나?”에 답할 때 필요한 데이터다.

```mermaid
erDiagram
    pharmaceutical_companies o|--o| suppliers : "제약사 연결"
    suppliers ||--o{ supplier_offers : "판매"
    products ||--o{ supplier_offers : "판매 품목으로 등록"
    supplier_offers ||--o{ supplier_offer_price_history : "가격 변경 기록"

    pharmaceutical_companies {
        bigint id PK
    }
    suppliers {
        bigint id PK
        bigint pharmaceutical_company_id FK,UK
    }
    products {
        bigint id PK
    }
    supplier_offers {
        text id PK
        bigint supplier_id FK
        bigint product_id FK
        integer unit_price_krw
        timestamptz price_changed_at
    }
    supplier_offer_price_history {
        bigint id PK
        text offer_id FK
        integer previous_price_krw
        integer new_price_krw
        timestamptz changed_at
    }
```

시연에서는 현재 단가와 변경 시각까지 저장했다. 가격 이력 테이블을 만들었지만 시연 직후 이력은 0건이었다. 다음 작업은 변경된 경우에만 현재 단가 갱신과 이력 추가를 한 트랜잭션에 묶는 것이다. 기존 판매 품목의 단가가 `NULL`인 경우에는 현재 SQL의 `<>`가 변경을 참으로 판정하지 않으므로, 기존 데이터의 최초 가격 등록도 함께 확인할 지점이다.

## 응답을 실제로 확인해 봤다

![단가 수정 API HTTP 검증 결과](https://velog.velcdn.com/images/chjcmy/post/c9a48aff-fa8f-4c5c-810a-65b394122c0b/image.png)

DB 의존성을 대체한 NestJS HTTP 테스트에서 200 응답과 `offerId`, `newPrice`, `changedAt` 세 필드를 확인했다. 판매 품목 전체가 필요하다고 막연히 생각했는데, 화면에서 어떤 한 줄을 바꿀지 먼저 정하니 SQL부터 응답까지 줄일 수 있었다. 실제 PostgreSQL과 약국 브라우저를 연결한 시연은 [13편](https://velog.io/@chjcmy/온유-개발기-13편-화면을-열어-둔-채-4800원이-4900원이-됐다)에 담았다.
