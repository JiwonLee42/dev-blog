#!/usr/bin/env node
// 옵시디언 memos/블로그 폴더 → 블로그(blog/posts, blog/posts.js) 발행
//   node publish.mjs          발행
//   node publish.mjs --check  파일은 안 바꾸고 무엇이 올라갈지만 보여 줌
//
// 올라가는 글: 블로그 폴더 아래(하위 폴더 포함) .md 중 frontmatter에 publish: true 인 것.
// 이름이 _ 로 시작하는 폴더(_템플릿 등)는 건너뜀.
import fs from 'node:fs';
import path from 'node:path';

const VAULT = '/Users/ijiwon/Documents/memos';
const SRC = path.join(VAULT, '블로그');
const BLOG = path.join(path.dirname(new URL(import.meta.url).pathname), 'blog');
const OUT = path.join(BLOG, 'posts');
const IMG = path.join(OUT, 'img');
const CATS = ['network', 'cs', 'db', 'spring', 'lang', 'infra', 'trouble', 'interview'];
const CHECK = process.argv.includes('--check');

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
for (const file of walk(SRC)) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const { meta, body } = parse(raw);
  if (!yes(meta.publish)) continue;
  const name = path.basename(file, '.md');
  const rel = path.relative(SRC, file);
  const cat = meta.category;
  if (!CATS.includes(cat)) { warn.push(`${rel}: category가 없거나 잘못됐어요 (${cat ?? '비어 있음'}). 건너뜀`); continue; }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(meta.date || '') ? meta.date : fs.statSync(file).mtime.toISOString().slice(0, 10);
  if (!meta.date) warn.push(`${rel}: date가 없어 파일 수정일(${date})을 썼어요`);
  posts.push({ file, rel, name, body, id: meta.slug || slugOf(name), cat, date,
    title: meta.title || name, tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [], sum: meta.summary });
}
const seen = new Map();
for (const p of posts) { if (seen.has(p.id)) throw new Error(`slug가 겹쳐요: ${p.id} (${seen.get(p.id)}, ${p.rel})`); seen.set(p.id, p.rel); }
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
      return linked ? `[${linked.title}](post.html?p=${encodeURIComponent(linked.id)})` : '';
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
    return linked ? `[${text}](post.html?p=${encodeURIComponent(linked.id)})` : text;
  });
  md = md.replace(/==(?=\S)([^=\n]+?)(?<=\S)==/g, '<mark>$1</mark>');                    // 하이라이트
  md = md.replace(/^>\s*\[!(\w+)\][+-]?\s*(.*)$/gm, (_, kind, t) => `> **${t || kind}**`); // 콜아웃
  md = md.replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]).replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]);
  return md.trim() + '\n';
}

const outPosts = posts.map(p => ({ ...p, md: convert(p) }))
  .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));

// 3) 쓰기
const q = s => JSON.stringify(s);
const manifest = `// 자동 생성 파일 — 직접 고치지 마세요.
// 글은 옵시디언 memos/블로그 폴더에서 쓰고, dev-blog 폴더에서 node publish.mjs 로 발행해요.
var POSTS = [
${outPosts.map(p => `  {id:${q(p.id)}, cat:${q(p.cat)}, date:${q(p.date)}, title:${q(p.title)},\n   sum:${q(p.sum || summarize(p.md))}, tags:${q(p.tags)}},`).join('\n')}
];
`;
if (!CHECK) {
  fs.mkdirSync(IMG, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.md')) fs.unlinkSync(path.join(OUT, f));
  for (const f of fs.readdirSync(IMG)) if (!images.has(f)) fs.unlinkSync(path.join(IMG, f));
  for (const p of outPosts) fs.writeFileSync(path.join(OUT, `${p.id}.md`), p.md);
  for (const [out, src] of images) fs.copyFileSync(src, path.join(IMG, out));
  fs.writeFileSync(path.join(BLOG, 'posts.js'), manifest);
  const html = ['index.html', 'post.html'].map(f => path.join(BLOG, f));
  const v = Date.now().toString(36);
  for (const f of html) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/posts\.js\?v=[\w]+/g, `posts.js?v=${v}`));
}

const count = CATS.map(c => `${c} ${outPosts.filter(p => p.cat === c).length}`).join(' · ');
console.log(`${CHECK ? '[확인만] ' : ''}글 ${outPosts.length}편, 이미지 ${images.size}개 ${CHECK ? '올라갈 예정' : '발행 완료'}`);
console.log(count);
if (warn.length) console.log('\n확인할 것:\n- ' + warn.join('\n- '));
