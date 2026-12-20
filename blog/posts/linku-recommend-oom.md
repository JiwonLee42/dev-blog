링큐의 링크 추천은 사용자 관심 키워드 등을 섞은 점수로 정렬하고, 커서 기반으로 페이지를 넘긴다. 첫 페이지는 멀쩡한데 **두 번째 커서 조회**에서 OOM이 났다.

## 처음 의심: 데이터를 너무 많이 읽었나

OOM이라고 하면 보통 DB 결과를 한꺼번에 너무 많이 메모리에 올린 경우를 떠올린다. 그런데 이번에는 DB에 쿼리가 나가기도 전에 터졌다.

## 원인: 거대한 점수식을 세 번 파싱했다

QueryDSL 코드는 대략 이랬다.

```java
NumberExpression<Double> totalScore = ...; // 매우 큰 점수식
NumberExpression<Integer> bucket = scoreBucketExpression(totalScore);

NumberExpression<Integer> selectedBucket =
        bucket.as(bucketAlias);             // SELECT에 점수식 전체

BooleanExpression seek =
        seekCondition(bucket, ...);         // WHERE에 점수식 전체 한 번 더
```

`totalScore` 안에는 `UserProfileKeyword` 상관 서브쿼리까지 들어 있어서 식 자체가 거대했다. 그런데 이 식이 쿼리 여러 곳에 그대로 펼쳐진다.

- `SELECT`: `selectedBucket` → `totalScore` 전체
- `WHERE`: `seekCondition(bucket)` → `totalScore` 전체
- `ORDER BY`: `bucketAlias` → alias 참조

첫 페이지에는 커서 조건이 없어서 `WHERE`에 점수식이 없다. 두 번째 페이지부터 커서 조건(`seek`)이 붙으면서 거대한 식이 한 번 더 들어가고, Hibernate의 ANTLR 파서가 이 HQL을 해석하다가 메모리가 바닥났다.

정리하면 이번 OOM은 **DB 실행 전, 애플리케이션 안에서 HQL 문법을 해석하는 단계**에서 났다. 데이터 양 문제가 아니라 쿼리 문자열 크기 문제였다.

## 점수식을 한 번만 계산할 수 없을까

`SELECT`에서 alias를 붙이고 `WHERE`에서 그 alias를 쓰면 될 것 같지만, 안 된다. SQL에서 `WHERE`는 `SELECT`보다 먼저 평가되기 때문이다. HQL도 `ORDER BY`에서는 alias를 쓸 수 있지만 `WHERE`에서는 실패한다.

```sql
SELECT score_expression AS score_bucket
FROM ...
WHERE score_bucket < :cursor  -- 사용 불가
```

대신 한 번 감싸면 된다. 안쪽에서 점수를 한 번만 계산하고, 바깥에서 alias를 재사용한다.

```sql
WITH scored AS (
    SELECT user_linku_id,
           score_expression AS score_bucket
    FROM ...
)
SELECT *
FROM scored
WHERE score_bucket < :cursor
ORDER BY score_bucket DESC, user_linku_id DESC
LIMIT :limit;
```

문제는 QueryDSL(JPQL)이 `FROM` 절 서브쿼리를 제대로 지원하지 않는다는 점이다.

## 선택지

1. 이 추천 쿼리만 네이티브 SQL + CTE로 바꾼다
2. 점수를 별도 테이블에 미리 계산해 저장해 두고, 조회는 저장된 점수로만 한다
3. 당장은 점수 구간(bucket)을 커서에서 빼고 ID 기반 커서만 쓴다

어느 쪽이든 핵심은 같다. **무거운 점수식은 한 번만 만든다.**

## 배운 것

- OOM이 났다고 무조건 데이터 양을 의심하지 않는다. 어느 단계(파싱, 실행, 결과 매핑)에서 터졌는지부터 본다.
- QueryDSL 표현식은 재사용하는 것처럼 보여도, 쓰는 곳마다 쿼리 문자열에 통째로 펼쳐진다.
- `WHERE`에서 `SELECT` alias를 쓰고 싶다면 서브쿼리나 CTE로 한 단계 감싸야 한다.
