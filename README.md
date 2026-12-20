# jiwon.log

이지원의 기술 블로그. 빌드 과정이 없는 정적 사이트이고, `blog/` 폴더가 그대로 GitHub Pages로 배포된다.

- 사이트: https://jiwonlee42.github.io/dev-blog/

## 글 쓰는 법 (Obsidian)

1. Obsidian 볼트의 `블로그/<카테고리>/` 폴더에 마크다운으로 글을 쓴다. 맨 위에 frontmatter를 둔다.

```yaml
---
title: "글 제목"
slug: my-post            # 주소에 쓰일 영문 id
category: spring         # network, cs, db, spring, lang, infra, trouble, interview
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

## 로컬에서 보기

```bash
python3 -m http.server 5178 --directory blog
```

## 방문자 수와 조회수

`blog/counter.js`가 Abacus(계정 없는 무료 카운터)로 센다. 방문자는 브라우저당 하루 한 번, 글 조회수는 세션당 한 번 올라가고, localhost에서는 올리지 않는다.
