누크 로컬 구동은 Mac 기준 약 9초, 전체 빌드는 54초가 걸렸다. 줄이기 전에 두 시간을 구분했다.

- **빌드 시간**: 소스를 컴파일하고 테스트, 패키징까지 해서 실행 가능한 JAR를 만드는 시간
- **구동 시간**: 그 JAR를 실행한 뒤 스프링이 빈을 준비하고 웹 서버가 요청을 받을 수 있게 되기까지의 시간

구동 시간을 줄이려면 스프링이 뜨는 동안 무슨 일을 하는지부터 알아야 했다.

## 스프링이 뜨는 과정

### 1. JVM이 JAR를 실행한다

`java -jar`를 실행하면 JVM이 뜬다. Spring Boot의 `bootJar`가 만든 JAR는 일반 JAR와 구조가 다르다.

```text
nook-0.0.1-SNAPSHOT.jar
├─ META-INF/MANIFEST.MF
├─ org/springframework/boot/loader/   # Boot 전용 실행 로더
└─ BOOT-INF/
   ├─ classes/                         # 우리 코드의 .class, application.yml, REST Docs 문서
   └─ lib/                             # spring-web, postgresql, redis 등 의존 라이브러리 JAR
```

의존 라이브러리는 각자 JAR라서 `lib` 안에 중첩돼 있다. Boot 로더가 이걸 읽을 수 있게 클래스패스를 구성한 뒤 `main()`을 실행하고, `SpringApplication.run()`이 스프링 컨테이너를 만든다.

### 2. 설정을 하나로 합친다

`application.yml` → `application-{프로필}.yml` → 환경 변수 → JVM 옵션 → 실행 인자 순서로 설정을 합쳐 하나의 `Environment`를 만든다. 활성 프로필에 따라 어떤 빈을 만들지도 여기서 갈린다. 환경별로 필요 없는 모듈은 애초에 등록되지 않게 하는 게 첫 번째 최적화 지점이다.

### 3. 컴포넌트 스캔

`@SpringBootApplication`에는 `@Configuration`, `@EnableAutoConfiguration`, `@ComponentScan`이 들어 있다. 컴포넌트 스캔은 패키지를 훑으며 `@Service`, `@Repository`, `@Controller` 같은 클래스를 찾는다.

이때 객체를 바로 만드는 게 아니라, "이 빈은 싱글톤이고, 생성자에 `UserRepository`가 필요하고, `@Transactional` 프록시가 붙을 수 있다" 같은 **설계 정보**를 먼저 등록한다. 스캔 범위가 넓을수록 이 작업이 많아진다.

### 4. 자동 설정

`build.gradle`에 든 라이브러리를 보고 인프라 빈을 추가한다. web이 있으면 `DispatcherServlet`과 내장 톰캣, JPA가 있으면 `DataSource`와 `EntityManagerFactory`, Redis가 있으면 `RedisConnectionFactory`를 준비한다. 무조건 만드는 건 아니고 `@ConditionalOnClass`, `@ConditionalOnProperty`, `@ConditionalOnMissingBean` 같은 조건을 평가한다.

### 5. 싱글톤 빈을 전부 미리 만든다

스프링의 기본값은 즉시 초기화다. 컨텍스트를 띄우는 동안 싱글톤 빈을 전부 만들어 둔다. DB 설정이나 JWT 환경 변수를 빠뜨렸을 때 요청 시점이 아니라 **구동 시점**에 터지게 해 주려는 선택이다.

빈 하나를 만드는 것도 `new` 한 번이 아니다. 의존성 그래프를 따라 아래부터 전부 만들어야 위의 빈을 만들 수 있다.

```text
UserController
  → UserService
      → UserRepository
          → EntityManager
              → EntityManagerFactory
                  → DataSource
```

첫 구동이 오래 걸리는 이유가 이거다.

### 6. 내장 톰캣 시작

톰캣이 뜨고, `ApplicationRunner`, `CommandLineRunner` 같은 초기화 작업(카테고리 초기 데이터 등)이 돈 뒤에야 요청을 받을 준비가 된다.

## 구동 시간: 로컬에서만 지연 초기화

누크는 멀티 모듈이 아니라서 스캔 범위를 크게 줄일 여지는 없었다. 대신 로컬 프로필에서만 지연 초기화를 켰다.

```yaml
spring:
  main:
    lazy-initialization: true
```

운영에서 켜면 위에서 말한 "구동 시점에 설정 오류 발견"이라는 장점을 잃는다. 그래서 로컬에서만 썼다.

## 빌드 시간: 54초를 쪼개 보기

Gradle 빌드 분석으로 어디서 시간이 드는지 봤다.

![](posts/img/Pasted-image-20260817183748.png)

| 구간 | 시간 | 비중 | 판단 |
|---|---|---|---|
| `:test` | 29.0초 | 약 54% | 1순위 |
| 초기화·Gradle 설정 | 10.9초 | 약 20% | 2순위 |
| `:compileJava` | 4.7초 | 약 9% | 보통 |
| `:asciidoctor` | 4.4초 | 약 8% | 문서 정책에 따라 분리 검토 |
| `:jacocoTestReport` | 1.2초 | 약 2% | 분리 |
| `:bootJar` | 1.0초 | 약 2% | 건드릴 필요 없음 |

`build` 한 번에 컴파일, 테스트, REST Docs 스니펫, Asciidoctor HTML, 문서를 JAR에 포함, JaCoCo 리포트, 커버리지 검증까지 전부 엮여 있었다.

```text
build
├─ assemble
│  └─ bootJar
│     └─ asciidoctor
│        └─ test
│           └─ jacocoTestReport  (finalizedBy)
└─ check
   ├─ test
   └─ jacocoTestCoverageVerification
```

### 한 일

1. **JaCoCo를 `check`로 옮겼다.** 커버리지 리포트와 검증은 `test`가 끝날 때마다가 아니라 `check`에서만 돌게 했다.
2. **Gradle 캐시와 병렬 실행을 켰다.**

```properties
org.gradle.caching=true              # 입력이 같으면 이전 task 결과를 재사용 (clean 해도 유지)
org.gradle.parallel=true             # 서로 의존하지 않는 task를 병렬로
org.gradle.configuration-cache=true  # 빌드 설정을 해석한 결과를 재사용
```

## 결과: 반은 성공, 반은 실패

코드를 안 바꾸고 다시 빌드할 때(clean 없이)는 확실히 빨라졌다.

- 초기화·설정: `10.887초 → 1.381초`
- 실행: `42.793초 → 11.400초`
- `bootJar`는 `UP-TO-DATE`, 피한 작업 6개로 약 30초 절약

그런데 전체 검증 빌드는 줄지 않았다.

| 항목 | 이전 | 이후 | 판단 |
|---|---|---|---|
| 변경 없는 반복 빌드 | - | 13초 | 캐시로 약 30초 절약 |
| `compileJava` | 4.70초 | 3.97초 | 측정 오차 범위 |
| 전체 검증 빌드 | 54초 | 58초 | **개선됐다고 말할 수 없음** |
| 테스트 | 29초 | 48초 | 이번 실행은 오히려 느림 |

캐시는 "같은 걸 다시 하지 않게" 해 줄 뿐, 테스트 자체를 빠르게 하지는 않는다. 전체 빌드의 절반이 테스트라서, 진짜로 줄이려면 다음은 테스트 쪽(컨텍스트 재사용, 느린 테스트 찾기)을 봐야 한다.

## 배운 것

- 빌드를 줄이기 전에 빌드 분석부터 본다. 감으로 고르면 2%짜리를 고치게 된다.
- 스프링의 즉시 초기화는 느린 대신 설정 오류를 일찍 잡아 준다. 지연 초기화는 로컬에서만.
- 숫자가 안 줄었으면 안 줄었다고 적는다. 반복 빌드 13초와 전체 빌드 58초는 다른 이야기다.
