// 로컬 미리보기: node dev.mjs → http://localhost:5179  (blog/ 파일이 바뀌면 화면이 자동으로 새로고침된다)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(import.meta.dirname, 'blog'), PORT = Number(process.env.PORT) || 5179;
const TYPE = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', md: 'text/plain', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon' };
const LIVE = `<script>(()=>{let up=0;const s=new EventSource('/__live');s.onmessage=()=>location.reload();s.onopen=()=>{if(up++)location.reload()}})()</script>`;
const clients = new Set(); let timer;
fs.watch(ROOT, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => clients.forEach(c => c.write('data: 1\n\n')), 150); });
http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__live') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(':\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return; }
  let file = path.join(ROOT, url);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404).end('없는 페이지예요'); return; }
  const ext = path.extname(file).slice(1), type = TYPE[ext] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type + (/^(text|application\/(json|xml))/.test(type) ? '; charset=utf-8' : ''), 'cache-control': 'no-store' });
  res.end(ext === 'html' ? fs.readFileSync(file, 'utf8') + LIVE : fs.readFileSync(file));
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
