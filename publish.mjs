#!/usr/bin/env node
// 옵시디언 memos/블로그 폴더 → 블로그(blog/posts, blog/posts.js) 발행
//   node publish.mjs          발행
//   node publish.mjs --check  파일은 안 바꾸고 무엇이 올라갈지만 보여 줌
//   node publish.mjs --cs <CS_STUDY 폴더>  CS_STUDY 저장소 글도 함께 발행 (GitHub Actions가 배포 때 이렇게 돌림)
//
// 글이 들어오는 곳은 두 군데다.
//   vault: 옵시디언 memos/블로그. 이 컴퓨터에서만 읽을 수 있다.
//   cs:    GitHub의 JiwonLee42/CS_STUDY 저장소. 배포 때 Actions가 받아 온다.
// 이번 실행에서 읽을 수 없는 쪽은 지난번 posts.js에 있던 글을 그대로 둔다.
//
// 올라가는 글: 블로그 폴더 아래(하위 폴더 포함) .md 중 frontmatter에 publish: true 인 것.
// 이름이 _ 로 시작하는 폴더(_템플릿 등)는 건너뜀.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { marked } from 'marked'; // 없으면 dev-blog 폴더에서 npm install

const VAULT = process.env.VAULT_DIR || '/Users/ijiwon/Documents/memos';
const SRC = path.join(VAULT, '블로그');
const BLOG = path.join(path.dirname(new URL(import.meta.url).pathname), 'blog');
const OUT = path.join(BLOG, 'posts');
const IMG = path.join(OUT, 'img');
const CATS = ['network', 'cs', 'db', 'spring', 'lang', 'infra', 'trouble', 'cert', 'books', 'interview'];
const CHECK = process.argv.includes('--check');
const csArg = process.argv.indexOf('--cs');
const CS_DIR = csArg > 0 ? path.resolve(process.argv[csArg + 1] || '') : null;
const CS_REPO = 'https://github.com/JiwonLee42/CS_STUDY';
const HAS_VAULT = fs.existsSync(SRC);
const SITE = 'https://jiwonlee42.github.io/dev-blog/';
const PAGES = path.join(BLOG, 'p'); // 글별 정적 페이지: p/<slug>/index.html
const CAT_INFO = { network: ['network', 'Network'], cs: ['algorithm', 'Algorithm'], db: ['database', 'Database'], spring: ['spring', 'Spring'],
  lang: ['language', 'Language'], infra: ['infra', 'Infra'], trouble: ['troubleshooting', 'Troubleshooting'],
  cert: ['certificates', 'Certificates'], books: ['books', 'Books'], interview: ['interview', 'Interview'] };
// frontmatter에 적어도 알아듣는 다른 이름들 (예전 한글 이름 포함)
const CAT_ALIAS = { '네트워크': 'network', '알고리즘': 'cs', algo: 'cs', '데이터베이스': 'db', '스프링': 'spring', kotlin: 'lang', 'Kotlin·Java': 'lang', '인프라': 'infra',
  incident: 'trouble', '트러블슈팅': 'trouble', '트러블슈팅·회고': 'trouble', '자격증 공부': 'cert', '책 읽기': 'books', '면접 질문 정리': 'interview' };
const postUrl = id => `p/${encodeURIComponent(id)}/`;

const warn = [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.name.startsWith('.') || e.name.startsWith('_') ? [] :
  e.isDirectory() ? walk(path.join(d, e.name)) :
  e.name.endsWith('.md') ? [path.join(d, e.name)] : []);

// 볼트 전체에서 첨부 파일 찾기 (이름으로)
let fileIndex;
function findAttachment(name) {
  if (!fileIndex) {
    fileIndex = new Map();
    const scan = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) scan(p); else if (!fileIndex.has(e.name)) fileIndex.set(e.name, p);
    } };
    scan(VAULT);
  }
  return fileIndex.get(name) || fileIndex.get(path.basename(name));
}

// 아주 작은 YAML frontmatter 파서 (key: value, [a, b], 여러 줄 - 목록)
function parse(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: raw };
  const meta = {}; let listKey = null;
  for (const line of m[1].split('\n')) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) { meta[listKey].push(unq(item[1])); continue; }
    const kv = line.match(/^([\w가-힣]+):\s*(.*)$/);
    if (!kv) continue;
    const [, k, v] = kv; listKey = null;
    if (v === '') { meta[k] = []; listKey = k; }
    else if (/^\[.*\]$/.test(v)) meta[k] = v.slice(1, -1).split(',').map(s => unq(s.trim())).filter(Boolean);
    else meta[k] = unq(v);
  }
  return { meta, body: raw.slice(m[0].length) };
}
function unq(s) {
  s = s.trim();
  if (s.startsWith('"') && s.endsWith('"')) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } }
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return s;
}
const yes = v => v === true || v === 'true' || v === 'yes';
const slugOf = name => name.normalize('NFC').replace(/[\\/:*?"<>|#^[\]%&=+]/g, ' ').trim().replace(/\s+/g, '-').toLowerCase();
const summarize = md => md.replace(/```[\s\S]*?```/g, '').replace(/<[^>]+>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^#+.*$/gm, '').replace(/[`*_>|#=-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 110);

// 1) 글 모으기
const posts = [];
for (const file of HAS_VAULT ? walk(SRC) : []) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const { meta, body } = parse(raw);
  if (!yes(meta.publish)) continue;
  const name = path.basename(file, '.md');
  const rel = path.relative(SRC, file);
  const cat = meta.category;
  if (!CATS.includes(cat)) { warn.push(`${rel}: category가 없거나 잘못됐어요 (${cat ?? '비어 있음'}). 건너뜀`); continue; }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(meta.date || '') ? meta.date : fs.statSync(file).mtime.toISOString().slice(0, 10);
  if (!meta.date) warn.push(`${rel}: date가 없어 파일 수정일(${date})을 썼어요`);
  posts.push({ src: 'vault', file, rel, name, body, id: meta.slug || slugOf(name), cat, date,
    title: meta.title || name, tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [], sum: meta.summary });
}

// 지난번 발행 결과 (이번에 못 읽는 쪽의 글을 그대로 두기 위해)
const previous = (() => {
  try {
    const code = fs.readFileSync(path.join(BLOG, 'posts.js'), 'utf8');
    return new Function(code + '; return POSTS;')().map(p => ({ ...p, src: p.src || 'vault' }));
  } catch { return []; }
})();
const keep = src => previous.filter(p => p.src === src).map(p => ({ ...p, kept: true, rel: `(지난번 ${src})`,
  sum: p.sum, md: fs.existsSync(path.join(OUT, `${p.id}.md`)) ? fs.readFileSync(path.join(OUT, `${p.id}.md`), 'utf8') : '' }));
const kept = [...(HAS_VAULT ? [] : keep('vault')), ...(CS_DIR ? [] : keep('cs'))];

// CS_STUDY 글: 주제 문서는 기본으로 올라가고, publish: false 이면 빠진다
const CS_SKIP = /^daily\//;                       // 날짜별 기록
const CS_FOLDER = [[/^cs\/database\//, 'db'], [/^cs\/network\//, 'network'], [/^cs\//, 'cs'], [/^backend\/infra\//, 'infra'], [/^backend\//, 'spring'],
  [/^language\//, 'lang'], [/^android\//, 'lang'], [/^infra\//, 'infra'], [/^projects\//, 'trouble'], [/^cert\//, 'cert'], [/^books\//, 'books'], [/^면접질문\//, 'interview']];
const csSlug = name => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
const catFrom = v => { if (!v) return null; v = String(v).trim();
  return CATS.find(c => c === v || CAT_INFO[c][0] === v || CAT_INFO[c][1] === v) || CAT_ALIAS[v] || null; };
function gitDate(file) {
  try {
    const out = execFileSync('git', ['-C', CS_DIR, 'log', '--diff-filter=A', '--follow', '--format=%as', '--', path.relative(CS_DIR, file)], { encoding: 'utf8' }).trim().split('\n');
    return out[out.length - 1] || null;
  } catch { return null; }
}
if (CS_DIR) {
  if (!fs.existsSync(CS_DIR)) throw new Error(`CS_STUDY 폴더가 없어요: ${CS_DIR}`);
  for (const file of walk(CS_DIR)) {
    const rel = path.relative(CS_DIR, file).split(path.sep).join('/');
    const base = path.basename(file, '.md');
    if (CS_SKIP.test(rel) || /^(README|topic-template)$/i.test(base) || /guide/i.test(base)) continue;
    const { meta, body } = parse(fs.readFileSync(file, 'utf8').replace(/\r/g, ''));
    if (meta.publish !== undefined && !yes(meta.publish)) continue;
    const cat = catFrom(meta.category) || (CS_FOLDER.find(([re]) => re.test(rel)) || [])[1];
    if (!cat) { warn.push(`CS_STUDY/${rel}: 카테고리를 정할 수 없어요. frontmatter에 category를 넣어 주세요. 건너뜀`); continue; }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(meta.date || '') ? meta.date : gitDate(file) || new Date().toISOString().slice(0, 10);
    const name = base.normalize('NFC');
    // 파일 이름이 compose1, lazy-layouts 처럼 영문 약칭이면 본문 첫 # 제목을 글 제목으로 쓴다
    const h1 = (body.match(/^# (.+)$/m) || [])[1]?.replace(/`/g, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
    const title = meta.title || (/^[a-z0-9_-]+$/i.test(name) && h1 ? h1 : name.replace(/_/g, ' '));
    posts.push({ src: 'cs', file, rel: `CS_STUDY/${rel}`, name, body, csRel: rel, id: meta.slug || csSlug(name), slugSet: !!meta.slug, cat, date,
      title, tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [], sum: meta.summary });
  }
}
// 면접 질문은 CS_STUDY(면접질문/)가 최신이다. 제목이 같은 볼트 글은 빼고, 그 글의 주소를 그대로 이어 쓴다
for (const p of posts.filter(p => p.src === 'cs' && p.cat === 'interview')) {
  for (const list of [posts, kept]) {
    const i = list.findIndex(v => v.src === 'vault' && v.cat === 'interview' && v.title.replace(/_/g, ' ') === p.title);
    if (i < 0) continue;
    if (!p.slugSet) p.id = list[i].id;
    list.splice(i, 1);
  }
  if (!p.slugSet && !p.id.startsWith('interview-')) p.id = 'interview-' + p.id;
}
// CS_STUDY 마크다운 → 블로그 마크다운: 첫 제목 줄 빼기, 상대 경로 링크와 이미지는 GitHub 주소로
function convertCs(p) {
  const dir = path.posix.dirname(p.csRel);
  const abs = (u, raw) => {
    if (/^([a-z]+:|#|\/)/i.test(u)) return u;
    const target = path.posix.normalize(path.posix.join(dir, decodeURI(u)));
    return raw ? `https://raw.githubusercontent.com/JiwonLee42/CS_STUDY/HEAD/${encodeURI(target)}` : `${CS_REPO}/blob/HEAD/${encodeURI(target)}`;
  };
  const fences = [];
  let md = p.body.replace(/(^|\n)(```|~~~)[\s\S]*?\n\2[^\n]*/g, m => `\u0000${fences.push(m) - 1}\u0000`);
  md = md.replace(/^\s*#\s+.*\n/, '');
  md = md.replace(/(!?)\[([^\]]*)\]\(<([^>]+)>\)|(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (m, b1, t1, u1, b2, t2, u2) => {
    const bang = b1 ?? b2, text = t1 ?? t2, u = u1 ?? u2;
    return `${bang}[${text}](${abs(u, bang === '!').replace(/\)/g, '%29')})`;
  });
  md = md.replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]);
  return md.trim() + '\n';
}

const seen = new Map();
for (const p of [...posts, ...kept]) seen.has(p.id) ? warn.push(`slug가 겹쳐서 뒤쪽 글은 뺐어요: ${p.id} (${seen.get(p.id)}, ${p.rel})`) : seen.set(p.id, p.rel);
const dupes = new Set(); { const s = new Set(); for (const p of [...posts, ...kept]) { if (s.has(p.id)) dupes.add(p); s.add(p.id); } }
const byName = new Map(posts.map(p => [p.name.normalize('NFC'), p]));

// 2) 옵시디언 문법 → 블로그 마크다운
const images = new Map(); // 블로그 파일명 → 원본 경로
function convert(p) {
  let md = p.body;
  const fences = []; // 코드 블록은 건드리지 않음
  md = md.replace(/(^|\n)(```|~~~)[\s\S]*?\n\2[^\n]*/g, m => `\u0000${fences.push(m) - 1}\u0000`);
  md = md.replace(/`[^`\n]+`/g, m => `\u0000${fences.push(m) - 1}\u0000`);  // 인라인 코드도
  md = md.replace(/%%[\s\S]*?%%/g, '');                                   // 주석
  md = md.replace(/!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, target, opt) => { // 이미지 임베드
    target = target.trim();
    if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(target)) {
      const linked = byName.get(target.normalize('NFC'));
      return linked ? `[${linked.title}](${postUrl(linked.id)})` : '';
    }
    const src = findAttachment(target);
    if (!src) { warn.push(`${p.rel}: 이미지를 못 찾았어요 (${target})`); return ''; }
    const out = path.basename(target).replace(/\s+/g, '-');
    images.set(out, src);
    const width = /^\d+$/.test(opt || '') ? ` width="${opt}"` : '';
    return width ? `<img src="posts/img/${encodeURIComponent(out)}" alt=""${width}>` : `![](posts/img/${encodeURIComponent(out)})`;
  });
  md = md.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, target, head, alias) => { // 노트 링크
    const linked = byName.get(target.trim().normalize('NFC'));
    const text = alias || target.trim();
    return linked ? `[${text}](${postUrl(linked.id)})` : text;
  });
  md = md.replace(/==(?=\S)([^=\n]+?)(?<=\S)==/g, '<mark>$1</mark>');                    // 하이라이트
  md = md.replace(/^>\s*\[!(\w+)\][+-]?\s*(.*)$/gm, (_, kind, t) => `> **${t || kind}**`); // 콜아웃
  md = md.replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]).replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]);
  return md.trim() + '\n';
}

const outPosts = [...posts.map(p => ({ ...p, md: p.src === 'cs' ? convertCs(p) : convert(p) })), ...kept].filter(p => !dupes.has(p))
  .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));

// 3) 쓰기
const q = s => JSON.stringify(s);
const manifest = `// 자동 생성 파일 — 직접 고치지 마세요.
// 글은 옵시디언 memos/블로그 폴더에서 쓰고, dev-blog 폴더에서 node publish.mjs 로 발행해요.
var POSTS = [
${outPosts.map(p => `  {id:${q(p.id)}, src:${q(p.src)}, cat:${q(p.cat)}, date:${q(p.date)}, title:${q(p.title)},\n   sum:${q(p.sum || summarize(p.md))}, tags:${q(p.tags)}},`).join('\n')}
];
`;
if (!CHECK) {
  fs.mkdirSync(IMG, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.md')) fs.unlinkSync(path.join(OUT, f));
  if (HAS_VAULT) for (const f of fs.readdirSync(IMG)) if (!images.has(f)) fs.unlinkSync(path.join(IMG, f)); // 볼트가 없으면 이미지는 그대로 둔다
  for (const p of outPosts) fs.writeFileSync(path.join(OUT, `${p.id}.md`), p.md);
  for (const [out, src] of images) fs.copyFileSync(src, path.join(IMG, out));
  fs.writeFileSync(path.join(BLOG, 'posts.js'), manifest);
  // 다른 사이트(포트폴리오)가 읽어 가는 글 목록
  fs.writeFileSync(path.join(BLOG, 'posts.json'), JSON.stringify(outPosts.map(p => ({ id: p.id, cat: p.cat, catName: CAT_INFO[p.cat][1],
    date: p.date, title: p.title, sum: p.sum || summarize(p.md), tags: p.tags, url: SITE + postUrl(p.id) }))) + '\n');
  const html = ['index.html', 'post.html'].map(f => path.join(BLOG, f));
  // 글 목록이 바뀔 때만 주소가 바뀌게 내용 해시로 (매번 시각을 쓰면 바뀐 게 없어도 페이지 85개가 다 바뀐다)
  const v = createHash('sha1').update(manifest).digest('hex').slice(0, 8);
  for (const f of html) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/posts\.js\?v=[\w]+/g, `posts.js?v=${v}`));
  writePages();
}

// 4) 검색 엔진용: 글마다 본문이 들어 있는 정적 페이지 + sitemap.xml
function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function writePages() {
  const tpl = fs.readFileSync(path.join(BLOG, 'post.html'), 'utf8');
  fs.rmSync(PAGES, { recursive: true, force: true });
  for (const p of outPosts) {
    const [slug, catName] = CAT_INFO[p.cat];
    const url = SITE + postUrl(p.id), desc = p.sum || summarize(p.md);
    const [y, m, d] = p.date.split('-').map(Number);
    const words = p.md.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, '').length;
    const tags = p.tags.length ? `<div class="tags">${p.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : '';
    const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: desc,
      datePublished: p.date, author: { '@type': 'Person', name: '이지원' }, url, keywords: p.tags.join(', ') }).replace(/</g, '\\u003c');
    const head = `<base href="../../">
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="jiwon.log">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="article:published_time" content="${p.date}">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${ld}</script>`;
    const html = tpl
      .replace('<meta charset="UTF-8">', () => `<meta charset="UTF-8">\n${head}`)
      .replace('<title>jiwon.log</title>', () => `<title>${esc(p.title)} | jiwon.log</title>`)
      .replace('<span id="crumbCat"></span>', () => `<span id="crumbCat">/${slug}</span>`)
      .replace('<h1 id="pt">불러오는 중</h1>', () => `<h1 id="pt">${esc(p.title)}</h1>`)
      .replace('<p class="meta" id="meta"></p>', () => `<p class="meta" id="meta"><span>${y}년 ${m}월 ${d}일</span><span>${catName}</span><span>읽는 데 ${Math.max(1, Math.round(words / 500))}분</span></p>`)
      .replace(/<article id="art">[\s\S]*?<\/article>/, () => `<article id="art">${marked.parse(p.md, { gfm: true, breaks: true })}${tags}</article>`)
      .replace('<script src="https://cdn.jsdelivr.net/npm/marked', () => `<script>window.POST_ID=${JSON.stringify(p.id)}</script>\n<script src="https://cdn.jsdelivr.net/npm/marked`);
    const dir = path.join(PAGES, p.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }
  const today = new Date().toISOString().slice(0, 10);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc><lastmod>${today}</lastmod></url>
${outPosts.map(p => `  <url><loc>${SITE + postUrl(p.id)}</loc><lastmod>${p.date}</lastmod></url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(BLOG, 'sitemap.xml'), sitemap);
}

const bySrc = ['vault', 'cs'].map(s => `${s} ${outPosts.filter(p => p.src === s).length}${outPosts.some(p => p.src === s && p.kept) ? '(지난번 그대로)' : ''}`).join(' · ');
const count = bySrc + '\n' + CATS.map(c => `${c} ${outPosts.filter(p => p.cat === c).length}`).join(' · ');
console.log(`${CHECK ? '[확인만] ' : ''}글 ${outPosts.length}편, 이미지 ${images.size}개 ${CHECK ? '올라갈 예정' : '발행 완료'}`);
console.log(count);
if (warn.length) console.log('\n확인할 것:\n- ' + warn.join('\n- '));
