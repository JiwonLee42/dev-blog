먹어도돼의 인증을 처음 받았을 때 구조부터 손봤다. 그리고 통합 테스트를 쓰다가 예상과 다르게 동작하는 버그 두 개를 찾았다.

## 먼저 고친 것: 토큰 종류 구분

기존 `JwtProvider`는 `validateToken`, `isExpiredToken`, `extractUserId`만 있었다. 액세스 토큰과 리프레시 토큰을 구분하지 않아서, **리프레시 토큰을 액세스 토큰처럼** 쓸 수 있었다. 수명이 긴 리프레시 토큰으로 API를 호출할 수 있다는 뜻이다.

- 두 토큰을 만들 때 모두 `type` 클레임을 넣는다
- `validateAccessToken`, `validateRefreshToken`으로 나누고, 필터는 액세스 토큰 검증 결과만 쓴다
- 커스텀 `userId` 클레임 대신 표준 `sub`(토큰의 주체)를 쓴다
- `jti`(토큰 고유 ID, UUID)를 넣는다. 회수, 블랙리스트, 재발급 추적에 쓴다

사용자 상태도 나눴다. `ACTIVE`는 로그인, `INACTIVE`는 로그인 대신 복구 흐름, `SUSPENDED`는 정지, `DELETED`는 삭제다.

## 버그 1: 탈취 의심 세션 삭제가 롤백된다

### 기대한 동작

1. DB에 없는 리프레시 토큰으로 재발급을 시도한다 (이미 쓰였거나 탈취된 토큰일 수 있다)
2. 토큰에서 `userId`를 꺼내, 탈취를 의심하고 그 사용자의 **모든** 리프레시 토큰을 지운다
3. `INVALID_REFRESH_TOKEN` 예외를 던진다

### 실제 동작

세션이 지워지지 않았다. `refresh()`는 `@Transactional`인데, 3번에서 런타임 예외를 던지니 2번의 삭제까지 **같이 롤백**됐다. 공격자를 막으려고 지운 세션이 예외 때문에 되살아난 것이다.

### 해결

삭제 로직을 별도 빈(`RefreshTokenRevoker`)으로 빼고 `REQUIRES_NEW`로 새 트랜잭션에서 실행했다. 바깥 트랜잭션이 롤백돼도 삭제는 이미 커밋된 상태로 남는다.

```kotlin
@Transactional(propagation = Propagation.REQUIRES_NEW)
fun revokeAllSessions(userId: Long) { ... }
```

같은 클래스 안에서 부르면 프록시를 거치지 않아 `REQUIRES_NEW`가 적용되지 않는다. 그래서 별도 빈이어야 한다.

## 버그 2: 탈퇴 유예 사용자가 500을 받는다

### 기대한 동작

탈퇴하고 14일이 안 지난 사용자가 로그인하면 "복구할 수 있다"는 화면으로 보내야 한다. 그래서 403(`ACCOUNT_RECOVERABLE`)을 줘야 한다.

### 실제 동작

500이 났다. 사용자 엔티티에 `@SQLRestriction("deleted_at IS NULL")`이 붙어 있어서, 탈퇴한 사용자는 **조회 자체가 안 됐다.** 소셜 계정은 있는데 연결된 사용자를 못 찾으니 예상하지 못한 예외가 터졌다.

### 해결

- 삭제된 사용자인지 확인할 때는 `@SQLRestriction`을 우회하는 조회 메서드(네이티브 쿼리)를 쓴다
- 로그인은 `ACTIVE` 사용자만 통과시키고, 삭제된 사용자는 복구 응답으로 분기한다

`@SQLRestriction`은 편하지만 "삭제된 데이터도 봐야 하는 곳"이 생기면 이렇게 우회로가 필요하다.

## 통합 테스트로 확인한 것

**`OAuthServiceTest`**
- 기존 `ACTIVE` 사용자, 신규 사용자 소셜 로그인 성공
- `DELETED` 사용자 소셜 로그인 시 `ACCOUNT_RECOVERABLE` 반환
- 복구 API 호출 시 `DELETED → ACTIVE` 후 토큰 발급
- 소셜 계정이 없거나 이미 `ACTIVE`이면 예외

**`AuthServiceTest`**
- 저장된 리프레시 토큰이 없으면 `INVALID_REFRESH_TOKEN`, 그리고 `revokeAllSessions(userId)`가 호출되는지 검증
- 로그아웃 후 같은 리프레시 토큰을 다시 쓰면 `INVALID_REFRESH_TOKEN`

두 버그 모두 단위 테스트로는 안 보였다. 실제 트랜잭션과 실제 엔티티 설정이 함께 돌아야 드러나는 문제였다.

## 카카오 연결 해제 웹훅

사용자가 카카오 앱 설정에서 직접 연결을 끊으면 카카오 서버가 우리 서버로 알려 준다. `app_id`, `user_id`가 쿼리로 오고, `AuthAccount`의 `provider = KAKAO`와 `providerAccountId = user_id` 조합으로 찾아 처리한다. 소셜 계정을 사용자 엔티티와 분리해 둔 덕분에 바로 조회할 수 있었다.

## 전체 설계 요약

버그를 고친 뒤 정리한 인증 구조는 이렇다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| `POST` | `/api/v1/auth/{provider}/login` | OIDC ID 토큰 검증 후 가입 또는 로그인 |
| `POST` | `/api/v1/auth/refresh` | 리프레시 토큰 로테이션으로 재발급 |
| `DELETE` | `/api/v1/auth/logout` | 로그아웃 |
| `DELETE` | `/api/v1/auth/withdraw` | `DELETED`로 변경, 모든 기기의 리프레시 토큰 즉시 만료 |
| `POST` | `/api/v1/auth/{provider}/recover` | 탈퇴 유예(14일) 중 복구 |

- 액세스 토큰 1시간, 리프레시 토큰 3일. 요청마다 DB를 조회하지 않고 클레임으로 인증 객체를 만든다
- 리프레시 토큰은 Redis에 `jti`와 함께 **원문이 아니라 `sha256` 해시**로 저장한다. 저장소가 유출돼도 토큰을 그대로 쓸 수 없다. 재사용이 감지되면 즉시 차단한다
- 개발용 로그인(`dev-login`)은 `@Profile("!prod")` 컨트롤러로 분리해서 운영에서는 빈 자체가 등록되지 않는다
- `@CurrentUser`에는 엔티티 대신 `userId`만 담는다. `SecurityContext`에 엔티티를 넣어 두면 엔티티가 바뀌었을 때 낡은 정보를 참조할 수 있다
- 14일이 지나면 카카오 연결을 끊고 실제로 삭제한다. 하드 삭제는 `@Modifying` JPQL로 직접 쓰고, 연관 테이블은 `@OnDelete(CASCADE)`로 DB가 지운다

## 배운 것

- 액세스와 리프레시는 같은 JWT라도 서로 대신 쓸 수 없게 만들어야 한다.
- "예외를 던지되 이 작업은 남겨야 한다"면 별도 트랜잭션이 필요하다.
- 전역 필터(`@SQLRestriction`)는 예외 경로에서 조용히 문제를 만든다. 통합 테스트로 잡는다.
