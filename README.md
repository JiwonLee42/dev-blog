# jiwon.log

이지원의 기술 블로그. 빌드 과정이 없는 정적 사이트이고, `blog/` 폴더가 그대로 GitHub Pages로 배포된다.

- 사이트: https://jiwonlee42.github.io/dev-blog/

## 글 쓰는 법 (Obsidian)

1. Obsidian 볼트의 `블로그/<카테고리>/` 폴더에 마크다운으로 글을 쓴다. 맨 위에 frontmatter를 둔다.

```yaml
---
title: "글 제목"
slug: my-post            # 주소에 쓰일 영문 id
category: spring         # network, cs, db, spring, lang, infra, trouble, cert, books, interview
date: 2026-12-20
summary: "목록에 보일 한두 줄 요약"
tags: ["Spring"]
publish: true
---
```

2. 발행 스크립트를 돌린다. 처음 한 번은 `npm install`로 마크다운 변환기(marked)를 설치한다. `![[이미지]]`, `[[위키링크]]`, `==하이라이트==`, 콜아웃을 블로그 형식으로 바꿔 `blog/posts/`와 `blog/posts.js`를 다시 만들고, 검색 엔진용으로 글마다 본문이 든 정적 페이지(`blog/p/<slug>/`)와 `blog/sitemap.xml`도 만든다.

```bash
node publish.mjs          # 발행
node publish.mjs --check  # 바꾸지 않고 검사만
```

3. 커밋하고 `main`에 push하면 GitHub Actions가 배포한다.

## CS_STUDY 글 (자동)

[CS_STUDY](https://github.com/JiwonLee42/CS_STUDY) 저장소의 주제 문서도 블로그에 올라간다. 배포할 때 GitHub Actions가 CS_STUDY를 받아 와서 `node publish.mjs --cs cs_study`로 합친다. 이 저장소에 커밋되지는 않는다.

- 올라가는 글: README, 양식, `daily/`를 뺀 .md 전부. 빼고 싶으면 맨 위에 `publish: false`. `면접질문/`은 면접 질문 정리 카테고리로 가고, 제목이 같은 볼트 글을 대신한다(주소는 볼트 글 것을 이어 씀).
- 카테고리: 폴더로 정한다 (`cs/database` Database, `cs/network` Network, `cs` Algorithm, `backend/infra` Infra, `backend` Spring, `language`·`android` Language, `infra` Infra, `projects` Troubleshooting, `cert` Certificates, `books` Books). 다르게 하려면 frontmatter `category:`.
- 그 밖에 frontmatter로 `title`, `date`, `slug`, `summary`, `tags`를 바꿀 수 있다. 날짜가 없으면 처음 커밋한 날. 제목이 없고 파일 이름이 `compose1`처럼 영문 약칭이면 본문 첫 `#` 제목을 쓴다.
- 반영 시점: CS_STUDY에 `BLOG_DISPATCH_TOKEN` 시크릿이 있으면 푸시하자마자. 없으면 이 Mac의 CS_STUDY 클론(`.git/hooks/pre-push`)이 푸시 때 배포를 돌리고, 대시보드의 ‘블로그에 올리기’도 배포를 돌린다. GitHub 예약 실행(매시 17분)은 몇 시간씩 밀리니 믿지 말 것.
- 로컬에서 미리 보려면: `node publish.mjs --cs <CS_STUDY 폴더>` (커밋 전에 그냥 `node publish.mjs`로 되돌리기).

## 로컬에서 보기

```bash
python3 -m http.server 5178 --directory blog
```

## 방문자 수와 조회수

`blog/counter.js`가 GoatCounter로 센다. 맨 위 `CODE`에 GoatCounter 사이트 이름을 넣으면 켜지고, 비어 있으면 숫자를 숨긴다. GoatCounter 설정에서 "Allow adding visitor counts on your website"를 켜야 숫자를 읽을 수 있다.

## 로컬에서 보기

`node dev.mjs` 를 실행하고 http://localhost:5179 를 연다. `blog/` 파일을 고치면 화면이 자동으로 새로고침된다.
