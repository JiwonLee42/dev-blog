누크는 Nginx 뒤에 `app-blue`, `app-green` 두 컨테이너를 두고 블루그린으로 배포한다. 구조는 단순하다.

```text
클라이언트 → Nginx → app-blue 또는 app-green
```

`nginx/conf.d/active.conf`가 "지금 트래픽이 어느 색으로 가는지"를 들고 있고, `deploy.sh`는 이렇게 동작하도록 짰다.

1. `active.conf`를 읽어서 현재 색(current)을 파악한다
2. 반대 색(target)에 새 이미지로 컨테이너를 띄운다
3. 헬스체크가 통과할 때까지 기다린다
4. `active.conf`를 target으로 바꾸고 `nginx -s reload`로 트래픽을 넘긴다
5. 잠깐 뒤 current(구버전) 컨테이너를 정지한다

로직 자체는 맞았는데, 실제로는 두 번에 걸쳐 문제가 터졌다.

## 1차: 배포할 때마다 502

### 증상

배포할 때마다 502가 났고, Nginx 로그에는 이런 에러가 찍혔다.

```text
connect() failed (113: Host is unreachable) while connecting to upstream
nook-app-green-dev could not be resolved (2: Server failure)
```

### 원인 1. 매 배포마다 Nginx가 재시작됐다

`deploy.sh` 첫 단계에서 Nginx까지 포함해 전체 서비스를 `up -d`로 올리고 있었다.

```bash
# 문제
docker compose up -d nginx redis npm npm_db ...
```

Docker Compose는 서비스 정의가 달라지면 컨테이너를 다시 만든다. Nginx가 다시 뜨면서 컨테이너 IP를 새로 캐싱하고, 그 뒤 app 컨테이너가 재생성되며 IP가 바뀌면 Nginx는 이미 죽은 IP로 요청을 보낸다. 그게 502였다.

**해결:** 배포 스크립트에서 Nginx를 빼고, Nginx 같은 인프라 컨테이너 생성은 `init.sh`로 분리했다. 배포는 Nginx를 절대 건드리지 않고 `reload`만 한다.

### 원인 2. DNS에 등록되기 전에 reload했다

헬스체크는 IP로 직접 접근해서 통과했다. 그런데 그 시점에는 Docker 내부 DNS에 새 컨테이너 이름이 아직 등록되지 않은 경우가 있었다.

```text
헬스체크 성공 (IP 직접 접근)
       ↓
nginx reload
       ↓
Docker DNS에 컨테이너 미등록 → Server failure (2)
```

**해결:** Nginx 컨테이너 안에서 컨테이너 이름으로 헬스체크를 한 번 더 한다. 이게 통과하면 Nginx가 실제로 그 이름을 찾을 수 있다는 뜻이다.

```bash
docker exec nook-nginx-dev wget -q -O /dev/null \
  "http://nook-app-$TARGET-dev:8080/actuator/health"
```

### 원인 3. nginx alpine 이미지에는 nslookup이 없다

처음에는 DNS 확인을 `nslookup`으로 하려다 실패했다. alpine 이미지에 없기 때문이다. 이미지 안에 있는 `wget`으로 바꿨다.

### 바뀐 deploy.sh

| 단계 | 변경 전 | 변경 후 |
|---|---|---|
| 1 | Nginx 포함 전체 `up` | Redis 실행만 확인 |
| 3 | 헬스체크 성공 시 바로 진행 | 헬스체크 성공 후 `sleep 3` |
| 4 | 바로 conf 수정 + reload | Nginx 안에서 이름으로 확인한 뒤 reload |
| 4 | reload 후 바로 진행 | reload 후 `sleep 2` |

같이 손본 것도 있다.

- `active.conf`의 resolver 캐시를 `valid=10s`에서 `valid=2s`로 줄였다.
- `~/.docker/config.json`에 ECR 인증 정보가 평문으로 저장된다는 경고가 떠서, `amazon-ecr-credential-helper`와 EC2 IAM Role로 바꿨다.

한 번은 Nginx가 `active.conf`와 함께 예전 `default.conf`까지 읽고 있어서, 로그에 옛날 고정 IP upstream이 계속 찍힌 적도 있다. `conf.d` 안에 남은 설정 파일도 같이 로드된다는 걸 이때 알았다.

## 2차: 블루그린인데 매번 blue만 뜬다

502가 사라진 뒤에도 이상한 점이 있었다. 서버를 보면 blue 없이 green만 떠 있거나, 트래픽을 받지 않는 예전 컨테이너가 정지되지 않고 남아 있었다.

### 원인: 상태 파일이 git 안에 있었다

`active.conf`가 git 저장소 안(`nginx/conf.d/active.conf`)에 있었고, 운영 배포 워크플로우는 매번 이 순서로 돌았다.

1. 배포 설정 동기화: `nginx/` 폴더 전체를 git에서 서버로 복사한다 (덮어쓰기)
2. `deploy.sh` 실행: `active.conf`를 읽어서 판단한다

1번에서 `active.conf`가 **git에 커밋된 초기값 `blue`로 매번 리셋**됐다. 직전 배포에서 green으로 전환해 놨어도, 다음 배포가 시작되자마자 그 기록이 지워진다.

그러면 `deploy.sh`는 매번 이렇게 착각한다.

> active.conf에는 blue가 활성이라고 써 있는데, blue 컨테이너가 안 떠 있네? 첫 배포인가 보다.

그래서 `current`가 빈 값이 되고, **항상 blue에만 새로 배포**했다. "이전 컨테이너 정지" 단계는 `current`가 있을 때만 돌기 때문에 통째로 건너뛰었다. 결국 전환이 아니라 매번 blue를 새로 찍어내는 셈이었고, 직전 컨테이너는 트래픽만 안 받은 채 계속 남았다.

### 해결: 상태는 배포가 덮어쓰지 않는 곳에

`active.conf`를 git 저장소 밖, 서버의 `$HOME/.deploy-state/nook-prod/active.conf`로 옮겼다. 설정 동기화 단계가 건드리지 않는 경로라서, `deploy.sh`가 마지막에 쓴 상태가 다음 배포까지 그대로 남는다.

git에는 `active.conf.default`라는 이름으로 초기값만 남겨 두고, 서버에 상태 파일이 아예 없을 때(진짜 첫 배포) 한 번만 복사해 쓴다.

다만 이 수정이 들어가기 전까지는 진짜 활성 상태가 어디에도 기록된 적이 없었다. 그래서 그때 실제로 떠 있던 green을 새 상태 파일에 한 번 직접 적어 줬다. 그렇지 않으면 그 배포 한 번은 또 첫 배포로 착각한다.

## 배운 것

- 배포 스크립트는 바꿀 것만 건드려야 한다. Nginx처럼 계속 떠 있어야 하는 컨테이너는 배포와 분리한다.
- "헬스체크 통과"와 "프록시가 그 컨테이너를 찾을 수 있다"는 다른 조건이다. 확인은 프록시가 보는 방식 그대로 한다.
- 배포가 남기는 **상태**와 git이 관리하는 **설정**은 같은 곳에 두면 안 된다. 설정 동기화가 상태를 지워 버린다.
