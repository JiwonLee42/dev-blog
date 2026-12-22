/* 도시의 건물 = 카테고리. 글 목록은 posts.js, 본문은 posts/<id>.md 에 있다. */
const CATS=[
 {id:'network',hue:[64,220,255],slug:'network',name:'Network',top:'mast',x:0.04,bw:0.072,bh:.52,
  desc:'HTTP · HTTP Cache · WebRTC · WebSocket · AWS SES · DNS · API Design'},
 {id:'cs',hue:[255,84,200],slug:'algorithm',name:'Algorithm',top:'flat',x:0.124,bw:0.064,bh:.4,
  desc:'Greedy · Stack · Queue · DP · Backtracking · BFS · DFS · Dijkstra'},
 {id:'db',hue:[150,124,255],slug:'database',name:'Database',top:'step',x:0.204,bw:0.102,bh:.6,
  desc:'PostgreSQL · MySQL · Redis · QueryDSL · Hibernate · pg_trgm · Testcontainers'},
 {id:'spring',hue:[64,220,255],slug:'spring',name:'Spring',top:'dish',x:0.32,bw:0.072,bh:.46,
  desc:'Spring Boot · Spring MVC · JPA · QueryDSL · Spring Security · Spring Batch · Redis · pgvector'},
 {id:'lang',hue:[255,84,200],slug:'language',name:'Language',top:'spire',x:0.408,bw:0.055,bh:.68,
  desc:'Java · Kotlin · Coroutine · Jetpack Compose · Android'},
 {id:'infra',hue:[64,220,255],slug:'infra',name:'Infra',top:'flat',x:0.48,bw:0.093,bh:.44,
  desc:'AWS · Docker · Nginx · GitHub Actions · Railway · Prometheus · Grafana · Loki · Sentry · k6'},
 {id:'trouble',hue:[255,84,200],slug:'troubleshooting',name:'Troubleshooting',top:'mast',x:0.592,bw:0.085,bh:.56,alert:true,
  desc:'Spring Batch · Transaction · FCM · LLM API · GA4 · OOM'},
 {id:'cert',hue:[64,220,255],slug:'certificates',name:'Certificates',top:'step',x:.705,bw:.07,bh:.5,
  desc:'SAA · SQLP · CCNA'},
 {id:'books',hue:[150,124,255],slug:'books',name:'Books',top:'flat',x:.8,bw:.075,bh:.38,
  desc:''},
];
CATS.forEach(c=>{c.posts=(typeof POSTS!=='undefined'?POSTS:[]).filter(p=>p.cat===c.id).map(p=>({...p,date:p.date.replaceAll('-','.')}))});
/* 건물이 아닌 섹션: 홈 맨 아래 면접 질문 정리 */
const INTERVIEW={id:'interview',slug:'interview',name:'Interview'};
/* 건물 위에 뜨는 경고 태그 */
const ALERTS=[
 {cat:'trouble',fx:.3,fy:.28,label:'OUT_OF_MEMORY'},
 {cat:'db',fx:.62,fy:.2,label:'SLOW_QUERY 412ms'},
];
