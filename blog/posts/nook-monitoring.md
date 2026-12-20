누크 모니터링은 두 번 만들었다. 처음에는 앱 서버 한 대에 관측 도구를 전부 같이 올렸고, 그게 서버를 압박해서 결국 모니터링 서버를 따로 떼어 냈다.

## 1차 구성: 앱 서버에 전부 올리기

처음 구조는 이랬다.

1. **애플리케이션**: JSON 형식으로 로그 파일을 남긴다
2. **Promtail**: 로그 파일을 읽어 Loki로 보낸다
3. **Loki**: 로그를 저장하고 검색한다
4. **Prometheus**: 앱의 메트릭을 주기적으로 수집한다
5. **Grafana**: 로그와 메트릭을 대시보드로 보여 주고 알림을 보낸다
6. **Discord**: 알림을 받는다

### 로그는 JSON으로, 롤링은 필수

Spring의 로그 엔진인 Logback에 `logstash-logback-encoder`를 붙여 로그를 JSON으로 남겼다. 그러면 Loki에서 필드 단위로 다루기 쉽다.

```xml
<appender name="FILE" class="ch.qos.logback.core.rolling.RollingFileAppender">
    <file>/var/log/app/app.log</file>
    <encoder class="net.logstash.logback.encoder.LogstashEncoder"/>
</appender>
```

파일 로그는 롤링 정책이 없으면 디스크가 언젠가 터진다.

```yaml
logging:
  logback:
    rollingpolicy:
      max-file-size: 10MB
      max-history: 7
      total-size-cap: 1GB
```

수집량도 정했다. Loki가 버티려면 DEBUG, INFO는 줄이고 WARN 이상을 중심으로 모으는 게 맞다.

### 컨테이너 로그가 안 보였다

Grafana에서 앱 로그가 하나도 안 보였다. Promtail에 `/var/log`만 마운트해 놨는데, 거기에는 syslog 같은 리눅스 로그만 있다. Docker 컨테이너 로그는 `/var/lib/docker/containers` 아래에 쌓인다.

```yaml
promtail:
  image: grafana/promtail:3.0.0
  volumes:
    - ./monitoring/promtail.yml:/etc/promtail/promtail.yml:ro
    - /var/log:/var/log:ro
    - /var/lib/docker/containers:/var/lib/docker/containers:ro
```

```yaml
# promtail.yml
scrape_configs:
  - job_name: docker
    static_configs:
      - targets: [localhost]
        labels:
          job: docker
          __path__: /var/lib/docker/containers/*/*.log
```

블루그린이라 컨테이너가 두 개라서, 볼 때는 컨테이너 이름으로 거른다.

```text
{container_name="nook-app-blue-dev"}
```

### 500이 나면 Discord로

Grafana 알림은 로그를 **개수**로 바꿔서 판단해야 한다. 1분 동안 500 로그가 몇 개 찍혔는지 세는 쿼리를 만들고, 기준을 넘으면 Discord 웹훅으로 보낸다.

```text
count_over_time({job="docker"} |= "500"[1m]) > 5
```

`> 0`으로 두면 너무 자주 울려서 기준을 높였다. 알림을 걸기 전에 Explore에서 같은 쿼리로 로그가 실제로 잡히는지 먼저 확인해야 한다. 로그가 안 보이면 알림도 절대 안 온다.

## 서버가 버티지 못했다

얼마 뒤 dev 서버 상태를 보니 이랬다.

```text
Mem:  911Mi total / 656Mi used / 254Mi available
Swap: 2.0Gi total / 827Mi used
```

1GB 인스턴스에 가용 메모리 254MB, 스왑 827MB. 만성적인 메모리 압박이었다. 앱 자체는 82MiB 정도였고, 9개 컨테이너 중 특히 Loki, Grafana, Prometheus, Promtail 같은 관측 도구가 메모리를 잡아먹고 있었다.

### 덤: 좀비 프로세스 110개

같이 보니 좀비 프로세스가 110개 쌓여 있었다. 전부 `curl`이고 부모는 `java`였다. 앱 코드는 `curl`을 부르지 않는다. 범인은 Docker `HEALTHCHECK`였다.

- 컨테이너에 `curl -f .../actuator/health` 헬스체크가 몇 초마다 돈다
- 끝난 `curl` 프로세스는 컨테이너 안에서 PID 1인 `java`에게 넘겨진다
- `java`는 init 프로세스가 아니라서 끝난 자식 프로세스를 거두지 못한다
- 그래서 헬스체크가 돌 때마다 좀비가 하나씩 쌓인다

컨테이너 안에서 PID 1이 무슨 역할을 하는지, 왜 앱 프로세스를 바로 PID 1로 띄우면 안 되는지 처음 알게 됐다. Docker에는 이 문제를 위해 PID 1에 작은 init 프로세스를 끼워 주는 옵션(`docker run --init`, Compose의 `init: true`)이 있다.

## 2차 구성: 모니터링 서버 분리

결론은 관측 도구를 앱 서버에서 빼는 것이었다.

```text
dev EC2         Nginx + App + Redis + Alloy
prod EC2        Nginx + App + Redis + Alloy
monitoring EC2  Prometheus + Loki + Grafana
```

세 서버는 Terraform으로 만들었다. 서로의 private IP를 알아야 해서 순서가 있다.

1. 모니터링 서버를 먼저 만든다
2. 모니터링 서버의 private IP를 dev/prod 변수에 넣고 dev/prod를 만든다
3. dev/prod의 private IP를 모니터링 서버 변수에 넣고, Prometheus 수집 대상에 반영해 다시 배포한다

앱 컨테이너에는 메모리 상한도 걸었다.

```yaml
app:
  mem_limit: 512m
  environment:
    JAVA_TOOL_OPTIONS: >-
      -Xms128m
      -Xmx320m
      -XX:+ExitOnOutOfMemoryError
```

### 역할 나누기

세 도구가 답하는 질문이 다르다.

| 도구 | 답하는 질문 | 예 |
|---|---|---|
| Prometheus | 언제부터 얼마나 나빠졌나 | 에러율이 10시부터 오름 |
| Grafana | 어디서 문제가 생겼나 | prod 서버 app |
| Loki | 무슨 일이 일어났나 | Redis 연결 타임아웃이 반복됨 |

**Prometheus**는 일정 주기(15초)마다 각 서버의 `/actuator/prometheus`를 긁어 와서 숫자 메트릭으로 저장한다. Spring 쪽에서는 Micrometer로 JVM 메모리와 GC, 스레드, HikariCP 커넥션 풀, Redis, HTTP 요청 수와 응답 시간을 내보내게 했다. 모든 메트릭에는 애플리케이션 이름 태그를 붙였다. 응답 시간은 100ms, 300ms, 1s 구간으로 나눠서 "요청의 99%가 300ms 안에 끝나는가"를 내부 목표로 본다.

**Alloy**는 각 서버에서 Docker 소켓으로 컨테이너 로그를 읽고, 어느 환경의 어느 컨테이너에서 나온 로그인지 라벨을 붙여 모니터링 서버의 Loki로 보낸다.

### Loki는 라벨만 인덱싱한다

Loki를 쓰면서 가장 중요했던 개념이다. Loki는 로그 본문 전체를 인덱싱하지 않는다. **라벨 조합만** 인덱싱하고, 라벨 조합이 같은 로그를 하나의 Stream으로 묶어 압축 Chunk로 저장한다.

```text
Stream 1  {environment="prod", service="app"}
  ├─ 10:00 ERROR Redis 연결 실패
  └─ 10:02 ERROR DB timeout
Stream 2  {environment="prod", service="nginx"}
  └─ 10:02 GET /api/books 500
```

검색은 거꾸로 돈다. "prod 서버 ERROR"를 찾으면 인덱스에서 해당 라벨의 Chunk 위치를 찾고, 그 Chunk만 읽어서 본문을 거른다.

```text
{environment="prod", service="app"} |= "Redis 연결 실패"
```

그래서 라벨에 `userId`, `requestId`, `traceId`처럼 매번 달라지는 값을 넣으면 안 된다. 값마다 Stream이 새로 생겨서 Loki 메모리를 잡아먹는다. 라벨은 범위를 좁히는 데 꼭 필요한 것(환경, 서비스, 블루/그린 슬롯)만 두고, 요청 추적용 `traceId`는 MDC로 로그 본문에 남겨 본문 검색으로 찾는다.

## 배운 것

- 작은 서버 한 대에 관측 도구를 다 올리면, 관측 도구가 관측 대상을 죽인다.
- 로그가 "안 보인다"면 수집 경로부터 의심한다. 컨테이너 로그는 `/var/log`에 없다.
- Loki의 라벨은 검색 조건이 아니라 저장 구조다. 라벨 설계가 곧 비용이다.
