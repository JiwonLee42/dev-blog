처음에는 느릴 것 같은 조회 API에 무작정 캐시를 붙였다. 그중 하나가 서재 상태 조회였는데, 사진이 들어간 페이지 응답을 통째로 Redis에 저장하는 구조였다. 응답 안에는 커서 응답(`CursorResponse`), 책 DTO, presigned 이미지 URL이 겹겹이 들어 있었다.

## 증상

첫 요청은 잘 된다. 그런데 같은 요청을 다시 보내면 500이 났다.

```text
Caused by: com.fasterxml.jackson.databind.exc.InvalidDefinitionException:
Cannot construct instance of `app.nook.global.dto.CursorResponse`
(no Creators, like default constructor, exist):
cannot deserialize from Object value (no delegate- or property-based Creator)
```

## 원인: 저장은 되는데 복원이 안 된다

캐시를 거치는 흐름은 이렇다.

```text
DB → 객체 → 캐시 저장(JSON) → 캐시 복원(JSON → 객체) → 응답
```

1. 첫 요청 결과를 Redis에 JSON으로 저장한다
2. 같은 요청이 다시 들어온다
3. Redis의 JSON을 응답 DTO로 복원한다
4. 그 안에 든 `CursorResponse`도 복원해야 한다
5. Jackson이 `CursorResponse`를 만드는 방법을 몰라서 실패한다

Jackson은 JSON을 객체로 바꿀 때 기본 생성자나, 어떤 생성자를 쓰라고 명시한 Creator가 필요하다. `CursorResponse`에는 둘 다 없었다. 첫 요청은 객체를 JSON으로 바꾸기만 해서 문제가 없었고, 캐시에서 **꺼내는** 두 번째 요청부터 터진 것이다.

## 해결

1. **커서 응답을 `record`로 바꿨다.** 조회용 DTO는 필드, 생성자, getter만 필요한 불변 데이터라 `record`가 맞다. `record`는 생성자가 명확해서 Jackson이 바로 복원할 수 있다.
2. **캐싱 범위를 다시 정했다.** 이미지 URL처럼 시간이 지나면 만료되는 값까지 들어간 페이지 전체를 캐싱하는 건 애초에 맞지 않았다. presigned URL은 캐시에 오래 두면 만료된 주소를 내보내게 된다. 결국 이 조회는 캐시를 걷어 냈다.

## 배운 것

- 캐시는 "저장"보다 "복원"에서 터진다. 캐싱할 DTO는 역직렬화가 되는지부터 확인한다.
- 캐시에 넣을 DTO는 `record`처럼 생성 방법이 분명한 불변 객체로 만든다.
- 만료되는 값(presigned URL 등)이 섞인 응답은 통째로 캐싱하지 않는다. 캐시할 대상은 느린 것이 아니라 **오래 변하지 않는 것**이다.
