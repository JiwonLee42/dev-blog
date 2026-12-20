링큐를 새 서버로 옮기면서 DB도 옮겨야 했다. 문제는 그 사이 코드의 엔티티 구조가 바뀌었다는 점이다. 테이블 이름이 바뀐 것도 있고, 기본키가 복합키로 바뀐 것도, 새 컬럼이 생긴 것도 있었다.

## dump를 직접 고치지 않는다

처음에는 원격 DB의 dump 파일을 열어서 새 구조에 맞게 고치려고 했다. 하지만 dump는 `CREATE TABLE`과 데이터가 섞인 거대한 파일이라, 손으로 고치다가 하나만 틀려도 어디서 틀렸는지 찾기 어렵다.

그래서 로컬에서 DB를 두 개로 나눴다.

```text
old_db = 원격 dump를 그대로 복원한 것 (기존 구조)
new_db = 현재 코드 기준으로 만든 빈 DB (새 구조)
```

흐름은 이렇다.

1. `old_db`에 원격 dump를 그대로 복원한다
2. `new_db`는 현재 엔티티 구조로 빈 테이블만 만든다
3. 테이블마다 `INSERT ... SELECT`로 old에서 new로 데이터를 옮긴다
4. 중복, `NOT NULL`, FK 에러를 하나씩 잡는다

dump는 old에만 넣고, 구조를 맞추는 일은 별도 SQL로 한다. 새 DB에는 `CREATE TABLE`이 아니라 **데이터 이관 SQL만** 실행한다. dump 전체를 새 DB에 그대로 실행하면 새 구조가 옛 구조로 덮인다.

## 경우별 이관 SQL

**기본키가 바뀐 경우.** 새 구조의 `curation_likes`가 `curation_like_id` 없이 복합키라면, 그 컬럼만 빼고 옮긴다.

```sql
INSERT INTO new_db.curation_likes (user_id, curation_id, created_at, updated_at)
SELECT user_id, curation_id, created_at, updated_at
FROM old_db.curation_likes;
```

**테이블 이름이 바뀐 경우.** `auth_account`가 `auth_accounts`가 됐다면 SELECT 쪽은 옛 이름, INSERT 쪽은 새 이름을 쓴다. 컬럼 이름이 바뀌었으면 같은 자리에 맞춰 적으면 된다.

```sql
INSERT INTO new_db.auth_accounts (social_account_id, user_id, provider, external_id, email, created_at, updated_at)
SELECT social_account_id, user_id, provider, external_id, email, created_at, updated_at
FROM old_db.auth_account;
```

**새 컬럼이 생긴 경우.** 옛 데이터에 없는 값은 기본값을 넣는다.

```sql
INSERT INTO new_db.some_table (id, name, new_status)
SELECT id, name, 'ACTIVE'
FROM old_db.some_table;
```

## 배운 것

- 구조가 바뀐 마이그레이션은 "옛 구조 그대로 복원"과 "새 구조로 옮기기"를 분리한다.
- 테이블 단위 `INSERT ... SELECT`는 실패한 테이블만 고쳐서 다시 돌릴 수 있다. 거대한 dump 하나를 고치는 것보다 훨씬 다루기 쉽다.
- 운영에 적용하기 전에 로컬에서 같은 순서로 한 번 끝까지 돌려 본다.
