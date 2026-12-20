누크 홈 화면은 월별 독서 집중 기록 통계와 날짜별로 가장 많이 읽은 책을 함께 보여 준다. 사용자가 앱을 열 때마다 호출되는 API라서, 여기가 느리면 앱 전체가 느리게 느껴진다.

## 문제

- 독서 집중 기록 로그가 쌓일수록 월별 통계를 낼 때 DB `GROUP BY` 비용이 커진다
- 같은 달 데이터를 반복해서 조회하는데도 매번 DB에서 다시 집계한다
- 날짜별 가장 많이 읽은 책도 요청마다 집계한다

## 원인: 컬럼에 날짜 함수를 씌웠다

기존 쿼리는 `started_at`에 날짜 함수를 적용하고 있었다.

```sql
EXTRACT(YEAR FROM started_at)
EXTRACT(MONTH FROM started_at)
EXTRACT(DAY FROM started_at)
```

컬럼에 함수를 씌우면 그 컬럼의 인덱스를 타기 어렵다. 데이터가 늘수록 풀 스캔, 랜덤 I/O, 정렬 비용이 같이 커진다. 조회가 잦은 홈 화면 API에는 맞지 않는 구조였다.

## 해결 1. 날짜 컬럼과 복합 인덱스

`focus_date` 컬럼을 따로 두고, 날짜 함수 대신 범위 조건으로 바꿨다.

```sql
focus_date >= :startDate
and focus_date < :endDate
```

조회 패턴은 "특정 서재의 한 달치"라서 `library_id`를 선두 컬럼으로 하는 복합 인덱스를 걸었다.

```text
(library_id, focus_date)
```

`EXPLAIN ANALYZE`로 인덱스를 실제로 타는지 확인했다.

## 해결 2. Redis ZSet에 미리 쌓아 두기

DB는 집중 기록 원본 저장소로 두고, 통계는 Redis ZSet에 누적했다.

- 집중 독서가 끝나면 `durationSec`을 계산해 ZSet에 더한다
- 조회할 때 Redis에 있으면 DB 집계 없이 바로 응답을 만든다
- 없으면 DB에서 조회해 Redis에 채운다

```text
key:    stats:monthly:books:{userId}:{yyyyMM}
member: {date}|{bookId}|{coverUrl}
score:  totalSec
```

ZSet은 score 기준으로 자동 정렬되니, 가장 많이 읽은 책은 `ZREVRANGE ... WITHSCORES`로 바로 꺼낼 수 있다. 정렬을 DB가 아니라 자료구조가 대신 해 주는 셈이다.

TTL은 월 단위 통계라는 점을 고려해 45~60일로 잡았다. 캐시와 원본이 어긋나는 경우를 대비해 야간 배치로 다시 집계하는 방법도 고려했다.

## k6로 네 가지 방식 비교

ZSet이 정말 나은지 확인하려고 방식 네 가지를 같은 조건에서 비교했다.

- 동시 사용자 50명, 30초
- 데이터 15만 건, 50만 건
- 지표: `avg`, `p95`, `max`

50만 건 기준 결과다.

| 방식 | avg | p95 | max |
|---|---|---|---|
| DB `GROUP BY` 직접 조회 | 7.93ms | 16.11ms | 103ms |
| Redis ZSet | 6.54ms | **12.85ms** | **24ms** |
| 집계 테이블 동기 갱신 | 6.34ms | 13.51ms | 121ms |
| 집계 테이블 비동기 갱신 | 6.64ms | 13.67ms | 59ms |

평균은 네 방식이 비슷했다. 차이는 꼬리 지연에서 났다. ZSet은 `p95`가 가장 낮았고, 특히 `max`가 103ms에서 24ms로 가장 안정적이었다. 집계 테이블 동기 갱신은 평균은 제일 좋았지만 `max`가 가장 튀었다.

```text
p95: 16.11ms → 12.85ms
max: 103ms   → 24ms
```

## 배운 것

- 인덱스가 있어도 컬럼에 함수를 씌우면 못 쓴다. 날짜는 범위 조건으로 묻는다.
- 성능 비교는 평균보다 `p95`, `max`를 봐야 차이가 보인다.
- 정렬이 필요한 집계는 정렬된 자료구조(ZSet)에 미리 쌓아 두면 조회가 단순해진다.
