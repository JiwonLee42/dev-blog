서버 배포 방식을 AWS,GCP가 아닌 Railway를 선택한 이유와 사용 방법, 현재 배포된 앱을 배포 및 운영하는 방식에 대해서 간단하게 설명하려고 합니다!


## 배경

Spring Boot를 Railway에 올리는 글은 생각보다 많지 않다. Node.js나 Next.js 배포 글은 넘쳐나는데, JVM 기반 애플리케이션을 Dockerfile로 배포하고 CLI로 운영하는 과정을 정리한 글은 별로 없어서 초반에 공식문서에 의존하느라 힘들었던 기억이 있다.

프로젝트를 Railway에 올리면서 겪은 걸 Dockerfile 작성, `railway.toml` 설정, CLI로 로그 보는 법, 그리고 AWS와의 비용 비교까지 한 번에 정리해본다.

결론부터 말하면 개발 서버와 운영 서버를 따로 두고 돌려도 한 달에 커피 두어 잔 값이면 충분하다. 왜 그런지 숫자로 풀어보겠다.

기술 스택을 SpringBoot로 선택했는데, 이번 프로젝트에서 중요하게 생각 한 건 가장 **빠르고 적은 비용**으로 배포하는 것이었다. 다른 대안도 있었지만, 1인 백엔드 개발을 하면서 운영하기 편하다고 생각해 선택하게 되었다.

## 1. 왜 Railway인가

Railway는 Git 저장소를 연결하면 빌드부터 배포, 헬스체크, 롤백까지 알아서 처리해주는 PaaS다. EC2 인스턴스를 띄우고 보안 그룹을 설정하고 ALB를 붙이고 RDS를 만드는 AWS의 초기 세팅 과정이 Railway에서는 대부분 생략된다. Dockerfile 하나만 저장소에 있으면 push할 때마다 이미지를 빌드해서 배포해주고, PostgreSQL 같은 DB도 서비스 추가 몇 번으로 붙는다.

대신 AWS만큼 세밀한 제어는 안 된다..
VPC를 직접 설계하거나 여러 리전에 걸친 인프라를 구성하는 건 Railway의 영역이 아니다.
그래서 개인 프로젝트나 초기 스타트업처럼 **빨리 배포하고 빨리 검증하는** 단계에 잘 맞는다.

## 2. Spring Boot에 맞는  Dockerfile 작성하기

Railway는 저장소에 `Dockerfile`이 있으면 자동으로 감지해서 빌드한다.
Spring Boot는 이미지 크기와 빌드 속도를 위해 멀티스테이지 빌드 + Layered JAR 조합을 쓰는 게 정석이다.
Railway는 빌드 시간을 단축하는게 핵심이다.

```dockerfile
# syntax=docker/dockerfile:1

# ---------- Build Stage ----------
FROM gradle:9.4.1-jdk21-jammy AS build
WORKDIR /app

# Gradle 스크립트만 먼저 복사해서 의존성 레이어를 캐싱
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle gradle
RUN --mount=type=cache,target=/home/gradle/.gradle \
    ./gradlew dependencies --no-daemon || true
# 소스 복사 후 빌드 (여기서부터만 캐시가 깨짐)
COPY src src
ENV GRADLE_OPTS="-Xmx512m -Xms256m"
RUN --mount=type=cache,target=/home/gradle/.gradle \
    ./gradlew bootJar --no-daemon -x test
# JAR을 레이어별로 추출 (dependencies / spring-boot-loader / snapshot-dependencies / application)
RUN java -Djarmode=layertools -jar build/libs/*.jar extract --destination extracted

# ---------- Runtime Stage ----------
FROM eclipse-temurin:21-jre-jammy
WORKDIR /app

RUN groupadd -r spring && useradd -r -g spring spring
USER spring

COPY --from=build /app/extracted/dependencies/ ./
COPY --from=build /app/extracted/spring-boot-loader/ ./
COPY --from=build /app/extracted/snapshot-dependencies/ ./
COPY --from=build /app/extracted/application/ ./

EXPOSE 8080
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
```



- **레이어 순서**: Gradle 스크립트와 `gradle/` 디렉토리를 소스 코드보다 먼저 복사한다. 그래야 소스만 바뀌었을 때 의존성 다운로드 레이어가 재사용된다.
- **Layered JAR**: Spring Boot 2.3+부터 지원하는 `layertools`로 외부 라이브러리와 애플리케이션 코드를 분리한다. 라이브러리는 거의 안 바뀌니까 재배포할 때마다 다시 받을 필요가 없다.
- **non-root 실행**: 런타임 이미지는 별도 유저로 띄운다. 컨테이너가 뚫려도 권한 확산을 줄여준다.

여기에 `.dockerignore`로 `build/`, `.gradle/`, 테스트 코드, 문서 파일을 제외하면 Railway로 올라가는 빌드 컨텍스트 자체가 작아져서 빌드 시작이 빨라진다.

## 3. `railway.toml`로 배포 설정 코드화하기

대시보드에서 클릭으로 설정할 수도 있지만, 헬스체크 경로나 재시작 정책 같은 값은 코드로 관리하는 게 낫다. 저장소 루트에 `railway.toml`을 두면 된다.

```toml
[build]
builder = "DOCKERFILE"
dockerfilePath = "Dockerfile"

[deploy]
startCommand = ""
healthcheckPath = "/actuator/health"
healthcheckTimeout = 300
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 5
overlapSeconds = 20
drainingSeconds = 15

# 환경별로 값을 다르게 줄 수도 있다
[environments.production.deploy]
restartPolicyMaxRetries = 10
```

- `healthcheckPath` / `healthcheckTimeout`: 이 경로가 200을 반환하기 전까지 새 배포를 라이브로 전환하지 않는다. Spring Boot는 기동이 느릴 수 있어서 기본 300초에서 시작하고, 로그를 보면서 조정하는 걸 추천한다.
- `overlapSeconds` / `drainingSeconds`: 새 컨테이너가 뜬 직후 구버전을 바로 죽이지 않고 겹치는 시간, 그리고 기존 연결을 정리할 시간이다. 짧으면 배포 중 요청이 끊길 수 있다.
- `restartPolicyType`: 비정상 종료 시 자동 재시작 여부. 운영 서버는 `ON_FAILURE`로 두는 게 일반적이다.

> **주의: `railway.toml`은 지금 deprecated 경로다.** Railway는 2026년 중반부터 Config as Code(`railway.toml`/`railway.json`)를 Infrastructure as Code로 대체하는 중이고, 기존 파일은 **2026-12-01**까지만 읽힌다. 이 시점 이후로는 신규 서비스는 아예 Config as Code를 선택할 수 없다. 지금 새로 시작한다면 CLI의 `railway migrate` 명령으로 `.railway/railway.ts`로 옮기는 걸 염두에 두는 게 좋다.
>
> ```ts
> // .railway/railway.ts
> import { defineRailway, service, postgres, project } from "railway/iac";
>
> export default defineRailway((ctx) => {
>   const db = postgres("postgres");
>   const api = service("api", {
>     source: github("owner/repo"),
>     env: { DATABASE_URL: db.env.DATABASE_URL },
>   });
>   return project("my-app", { resources: [api, db] });
> });
> ```
>
> `railway plan`으로 변경 사항을 미리 보고 `railway apply`로 반영하는 구조다. 아직 베타지만 방향은 명확하니 새 프로젝트라면 처음부터 이쪽으로 가는 것도 고려할 만하다.

## 4. CLI로 로그 보고 dev/prod 오가기

대시보드를 매번 열어서 로그를 확인하는 것보다 터미널에서 바로 보는 게 훨씬 빠르다. 자주 쓰는 흐름은 이렇다.

```bash
# 최초 1회: 로그인 + 프로젝트 연결
railway login
railway link

# 지금 어떤 프로젝트/환경에 연결돼 있는지 확인
railway status

# 환경 전환 (dev ↔ production)
railway environment          # 인터랙티브하게 선택
railway environment production
railway environment dev

# 현재 연결된 환경의 배포 로그 스트리밍
railway logs
railway logs --build         # 빌드 로그만 보고 싶을 때
railway logs -n 200          # 최근 200줄만

# 특정 서비스를 지정해서 보고 싶으면
railway logs -s api

# DB 셸에 바로 붙기
railway connect postgres

# 로컬에서 Railway 환경변수를 그대로 주입해서 실행 (로컬 ↔ 운영 DB 연결 등)
railway run ./gradlew bootRun
railway shell                # 셸 자체에 환경변수 주입

# 환경변수 확인/설정
railway variables
railway variables --set "SPRING_PROFILES_ACTIVE=prod"
```

실제로 자주 쓰는 패턴은 이렇다. 로컬에서 기능 개발하다가 `railway environment dev`로 전환한 뒤 `railway logs -s api`로 dev 서버 반응을 지켜본다. 배포가 끝나고 운영 반영을 확인할 때는 `railway environment production`으로 바꾸고 다시 `railway logs`를 띄운다. `-s`, `-e` 플래그로 서비스/환경을 매번 명시하면 전환 없이도 원하는 로그를 바로 볼 수 있어서, 두 환경을 자주 오가는 상황에서는 이 플래그 조합을 alias로 만들어두는 걸 추천한다.

## 5. 실제로 얼마 나오나 — AWS와 비교

### Railway는 실사용량만큼만 낸다

Railway Hobby 요금제는 월 $5 구독료에 $5 상당의 사용량이 포함돼 있다. 사용량이 $5를 넘지 않으면 구독료 $5만 청구되고, 넘으면 초과분만 추가로 청구된다. 사용량은 이렇게 계산된다.

| 항목 | 단가 |
|---|---|
| vCPU | $20 / vCPU / 월 |
| RAM | $10 / GB / 월 |
| Network Egress | $0.05 / GB |
| Volume 저장공간 | $0.15 / GB / 월 |

여기서 중요한 게 하나 있는데, **같은 프로젝트 안에서 서비스끼리 주고받는 트래픽(예: API ↔ DB)은 egress 과금 대상이 아니다.** `*.railway.internal` 도메인으로 통신하면 Railway 내부망을 타기 때문이다. 그래서 API 서버와 DB를 같은 프로젝트에 두면 외부로 나가는 트래픽만 신경 쓰면 된다.

실제로 이 프로젝트를 dev/production 두 환경으로 한 달 내내 돌려본 청구 금액은 **$10.39**였다. API 서버와 PostgreSQL을 환경별로 각각 하나씩, 총 4개 서비스를 24시간 띄워놓은 상태에서 나온 실측치다. Hobby 요금제 기본료 $5에 포함된 크레딧을 다 쓰고도 초과분이 5달러 남짓밖에 안 나왔다는 뜻이다.

즉 개발 서버와 운영 서버를 **둘 다** 24시간 띄워놔도 한 달에 만 원 남짓이면 끝난다는 얘기다.

### AWS로 같은 걸 하면

가장 단순한 구성(EC2 + RDS + ALB) 하나만 잡아도 이렇다.

| 항목 | 월 비용 (us-east-1 기준) |
|---|---|
| EC2 t3.micro (On-Demand) | 약 $7.6 |
| RDS db.t3.micro (PostgreSQL) | 약 $21.9 |
| ALB (기본 요금만, LCU 사용량 제외) | 약 $16.4 |
| **환경 1세트 합계 (스토리지·트래픽 제외)** | **약 $46** |

여기에 RDS 스토리지, EBS 볼륨, 데이터 전송료, 프라이빗 서브넷을 쓴다면 NAT Gateway($30대/월 + 처리량 과금)까지 더해진다. 이 최소 구성만으로도 이미 Railway의 dev+production 합계보다 두 배 넘게 나온다. 여기에 dev 환경까지 하나 더 만들면 단순 계산으로도 월 $90~100대에 진입한다. 물론 dev용 인스턴스를 밤에 꺼두거나 스케줄링해서 줄이는 방법도 있지만, 그 자체가 별도의 운영 부담이다. Railway는 사용한 만큼만 자동으로 과금되기 때문에 그런 걸 신경 쓸 필요가 없다.

정리하면, dev+production을 합쳐서 실제로 청구된 금액($10.39)은 AWS 최소 구성 **한 환경**의 비용(약 $46)에도 못 미친다. 같은 걸 AWS로 두 환경 만든다고 가정하면 대략 $92, 거의 9배 차이다. 트래픽이 커지고 세밀한 인프라 제어가 필요해지는 시점부터는 AWS 쪽 계산이 달라지겠지만, 포트폴리오·초기 서비스 단계에서는 Railway 쪽 비용 이점이 확실하다.

## 6. 장점 정리

- Dockerfile 하나로 배포 파이프라인이 끝난다. VPC, 보안 그룹, ALB 리스너 룰 같은 걸 직접 만질 필요가 없다.
- 같은 프로젝트 안의 서비스 간 통신은 내부망을 타서 egress 비용이 안 든다.
- CLI가 로그인, 링크, 로그 스트리밍, 환경 전환, DB 접속까지 커버해서 대시보드를 거의 안 열게 된다.
- 사용한 만큼만 청구되는 구조라 dev/prod를 나눠도 부담이 적다.
- Dockerfile은 그대로 두고 나중에 ECR + ECS로 옮길 수 있어서, Railway로 시작했다가 AWS로 이전하는 경로도 막혀 있지 않다.

## 7. 주의할 점

- **Serverless(구 App Sleeping) 옵션은 API 서버엔 끄는 걸 추천한다.** 10분 이상 트래픽이 없으면 컨테이너가 잠들 수 있고, 깨어나는 첫 요청에서 502가 날 수도 있다. 인증 붙은 API처럼 응답 지연에 민감한 서비스는 기본적으로 Off로 두는 게 낫다.
- **헬스체크 타임아웃을 너무 짧게 잡으면 오탐이 난다.** Spring Boot는 DB 커넥션 풀 초기화, Hibernate 부트스트랩 때문에 기동이 느릴 수 있다. 배포가 자꾸 실패로 뜬다면 타임아웃부터 늘려보고, 그래도 안 되면 배포 로그에서 어디서 멈추는지 먼저 확인한다.
- **시크릿은 Git에 올리지 말고 Railway Variables에서만 관리한다.** `railway variables --set`으로 CLI에서도 바로 설정할 수 있다.
- **`railway.toml`은 2026-12-01 이후 읽히지 않는다.** 지금 새로 세팅한다면 Infrastructure as Code(`.railway/railway.ts`) 쪽으로 바로 가는 것도 고려할 만하다.

## 8. 마치며

Railway는 "일단 배포해서 돌아가는 걸 보고 싶다"는 단계에 최적화된 플랫폼이다. Dockerfile을 정성 들여 최적화하고, `railway.toml`(혹은 이제는 IaC)로 배포 조건을 코드화하고, CLI로 dev/prod를 오가며 로그를 보는 흐름만 익히면 AWS 대비 훨씬 적은 설정 비용으로 운영 서버 하나, 개발 서버 하나를 동시에 굴릴 수 있다. 트래픽이 커지면 그때 AWS나 다른 인프라로의 전환을 고민해도 늦지 않다.



---

### 참고 자료

- [Railway Pricing Plans](https://docs.railway.com/pricing/plans)
- [Railway CLI 문서](https://docs.railway.com/cli)
- [Railway Config as Code Reference](https://docs.railway.com/config-as-code/reference)
- [Railway Infrastructure as Code Reference](https://docs.railway.com/infrastructure-as-code/reference)
- [Railway Private Networking](https://docs.railway.com/networking/private-networking)
- [Railway Dockerfiles 문서](https://docs.railway.com/builds/dockerfiles)
- [AWS RDS Pricing](https://aws.amazon.com/rds/pricing/)
- [AWS Elastic Load Balancing Pricing](https://aws.amazon.com/elasticloadbalancing/pricing/)
- [db.t3.micro pricing — Vantage](https://instances.vantage.sh/aws/rds/db.t3.micro)
