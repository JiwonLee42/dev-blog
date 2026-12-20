링큐의 로그인, 로그아웃, 리프레시 토큰을 다시 짜면서 정리한 내용이다. 두 가지를 봤다. 여러 기기에서 동시에 로그인할 때 리프레시 토큰을 어떻게 저장할지, 그리고 컨트롤러에서 로그인한 사용자를 어떻게 꺼낼지.

## 기기별 리프레시 토큰

### 저장 구조

동시 로그인을 허용하려면 토큰이 사용자당 하나가 아니라 **기기당 하나**여야 한다. Redis Hash로 이렇게 잡았다.

```text
key:   {userId}:{provider}
field: {deviceId}
value: tokenId, deviceType, createdAt, expiresAt
```

기존에는 리프레시 토큰 자체에 고유 식별자가 없어서 "어느 기기의 토큰인지" 구분할 수 없었는데, `deviceId`를 field로 두면서 해결했다. 로그아웃은 그 기기 field만 지우고, 탈퇴는 key 전체(`deleteAllTokens()`)를 지운다.

### 재발급 경쟁 조건과 Lua

재발급은 "기존 토큰 확인 → 새 토큰 저장"이 한 번에 일어나야 한다. 같은 기기에서 재발급 요청이 거의 동시에 두 번 오면, 둘 다 기존 토큰 확인을 통과한 뒤 각자 새 토큰을 저장하는 경쟁 조건이 생길 수 있다.

Redis Lua 스크립트는 스크립트 전체를 **중간에 다른 명령이 끼어들지 않게** 한 번에 실행한다.

- `KEYS[n]`: 다룰 Redis key
- `ARGV[n]`: 값과 파라미터
- `redis.call()`: Redis 명령 실행

재고 감소, 중복 요청 방지, 분산 락처럼 "읽고 판단하고 쓰기"를 쪼개면 안 되는 곳에 쓴다.

## 로그인한 사용자를 꺼내는 방식

### 누크 방식

- **`JwtFilter`**: 토큰에서 `userId`를 꺼내 사용자를 조회하고, `CustomUserDetails`에 넣어 principal로 저장한다
- **`CurrentUserArgumentResolver`**: `@CurrentUser`가 붙은 파라미터에 principal 안의 사용자를 꺼내 넘긴다

컨트롤러는 principal 안이 어떻게 생겼는지 몰라도 된다. `@AuthenticationPrincipal CustomUserDetails`를 직접 쓰면 Security의 principal 구조를 컨트롤러가 알아야 한다.

예외 처리는 단계별로 나눴다.

| 담당 | 언제 |
|---|---|
| `JwtExceptionFilter` | JWT 파싱·검증 중 필터 단계 예외 |
| `AuthenticationEntryPoint` | 인증이 안 됨 → 401 |
| `AccessDeniedHandler` | 로그인은 됐지만 권한이 없음 → 403 |
| `@ExceptionHandler` | 컨트롤러 안에서 생긴 일반 예외 |

### 링큐 방식의 문제

- 컨트롤러나 `UserUtils`에서 principal의 null, 타입을 직접 확인한다
- principal 구조가 바뀌면 컨트롤러를 전부 고쳐야 한다
- 요청마다 DB 조회를 강제한다

그래서 링큐도 Resolver 방식으로 옮기는 방향으로 정리했다.

### 관리자 권한은 체인으로

관리자 API가 생기면 경로별 권한을 한 체인에 둘 수 있다.

```java
.authorizeHttpRequests(auth -> auth
    .requestMatchers("/api/auth/**").permitAll()
    .requestMatchers("/api/admin/**").hasRole("ADMIN")
    .requestMatchers("/api/**").authenticated()
    .anyRequest().authenticated())
```

관리자와 사용자의 인증 방식 자체가 다르면 `SecurityFilterChain`을 두 개로 나누는 방법도 있다.

## 배운 것

- 동시 로그인은 토큰을 기기 단위로 식별하는 데서 시작한다.
- "확인하고 쓰기"는 Redis에서도 경쟁 조건이 생긴다. 원자적으로 묶어야 한다.
- 컨트롤러가 Security 내부 구조를 모르게 하면, 인증 방식이 바뀌어도 컨트롤러는 그대로다.
