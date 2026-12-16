# 온유 개발기 8편 · 스프링의 Bean, NestJS에서는 누가 관리할까?

**태그** · `#개발일지 #의존성주입 #NestJS #Spring #TypeScript`

**한 줄 요약** · 온유 코드에서 Nest가 재사용하는 Provider와 요청마다 값이 채워지는 DTO의 흐름을 따라가 봤다.

---

스프링에서 Bean을 쓰다가 NestJS 코드를 보니 궁금한 게 있었다. 컨트롤러 생성자에 `MembersService`를 적으면, 이 객체는 누가 만들어서 넣어줄까? 그리고 `@Query()`로 받은 DTO도 같은 방식으로 만들어지는 걸까?

## 서버가 시작할 때 Provider가 연결된다

온유의 `main.ts`는 `NestFactory.create(AppModule)`로 서버를 시작한다. Nest의 IoC 컨테이너는 모듈의 `imports`와 `providers`를 읽어서 어떤 객체를 어디에 주입할지 정한다. 스프링에서 `ApplicationContext`가 Bean을 관리하던 역할과 닮았다.

온유에서 `MembersModule`은 `MembersService`를 `providers`에 등록하고 `exports`로 공개한다. `CatalogModule`이 `MembersModule`을 가져오기 때문에 품목 등록 요청 컨트롤러에서 생성자로 `MembersService`를 받을 수 있다. 기본 범위인 Provider는 같은 인스턴스를 재사용한다. [NestJS Provider 문서](https://docs.nestjs.com/providers) · [모듈 문서](https://docs.nestjs.com/modules)

![NestJS 앱 시작 시 Provider를 주입하는 흐름과 HTTP 요청마다 DTO를 만드는 흐름](images/08-nest-provider-query-dto.png)

## 요청이 들어오면 파이프가 DTO를 만든다

의약품 검색에서는 `@Query(new DrugSearchQueryPipe(true))`로 검색 조건을 받는다. 여기서 파이프는 코드에서 직접 만들고, Nest는 요청마다 파이프를 실행한다. 파이프가 검색 기준과 검색어를 검증·변환한 결과를 `DrugSearchQueryDto`로 받아 컨트롤러에 넘긴다. [NestJS 검증 문서](https://docs.nestjs.com/techniques/validation)

`true`는 온유에서 만든 `allowEmpty` 옵션이다. DB 기본 목록을 조회하는 경로에서 쿼리 파라미터를 하나도 보내지 않으면 `category: "productName"`, `q: ""`를 채운다. `?q=`처럼 빈 값을 보낸 요청은 검증에서 거절된다. 식약처 직접 검색에는 이 옵션을 켜지 않아서 검색 조건이 필요하다.

## 다음에 볼 것

지금은 클래스 이름이 주입 토큰이 되는 `MembersService`를 봤다. 다음엔 `MEMBER_STORE`처럼 심볼을 토큰으로 쓰는 코드를 따라가 볼 생각이다. 서비스에서 그 토큰을 어떻게 받고, 모듈의 `useExisting`이 어떤 레포지토리 인스턴스로 연결하는지 보면 Nest의 의존성 주입을 한 단계 더 이해할 수 있을 것 같다.
