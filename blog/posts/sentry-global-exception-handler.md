먹어도돼는 Railway에 배포하고, 메트릭은 OTLP push로 보낸다. 메트릭이 JVM에서 대시보드까지 가는 과정은 [메트릭 수집 글](post.html?p=spring-metrics-monitoring)에 정리했다. 이 글은 에러 추적 쪽 이야기다.

## 증상: Issues가 늘 비어 있다

Sentry SDK는 초기화돼 있었는데 Issues 탭이 늘 비어 있었다. 원인은 `GlobalExceptionHandler`였다. 모든 예외를 여기서 잡아 응답으로 바꾸다 보니, **Sentry까지 올라가는 예외가 하나도 없었다.**

```kotlin
@ExceptionHandler(Exception::class)
fun handleUnknown(e: Exception, request: WebRequest): ResponseEntity<Any> {
    log.error("Unhandled exception", e)
    // 예상하지 못한 5xx만 Sentry로 보낸다
    Sentry.captureException(e)
    ...
}
```

비즈니스 예외와 검증 예외(4xx)는 각자의 핸들러에서 처리되니 여기에 오지 않는다. 그래서 알림 노이즈 없이 **처리하지 못한 500만** Sentry로 간다. 검증할 때는 일부러 500을 내는 임시 엔드포인트를 별도 커밋으로 만들고, 확인한 뒤 되돌렸다.

같이 발견한 것도 있다. 운영 설정에만 `send-default-pii: true`가 켜져 있었다. 건강 데이터를 다루는 앱이라 개인정보가 Sentry로 넘어가지 않게 `false`로 맞춰야 했다.

## Railway 배포 설정

헬스 체크와 재시작 정책을 `railway.toml`로 코드에 남겼다.

```toml
[deploy]
healthcheckPath = "/actuator/health/readiness"
healthcheckTimeout = 300
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 10
```

liveness가 아니라 readiness를 헬스 체크로 쓴 건, DB 연결 같은 의존성까지 준비돼야 트래픽을 받게 하기 위해서다.

## 배운 것

- 전역 예외 핸들러는 에러 추적 도구의 눈을 가린다. 무엇을 보낼지 직접 정한다.
- 4xx까지 보내면 알림이 노이즈가 된다. 처리하지 못한 5xx만 보낸다.
- 건강 데이터를 다루면 에러 리포트에 실려 나가는 개인정보도 설정으로 막는다.
