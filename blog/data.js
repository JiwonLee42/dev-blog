/* 도시의 건물 = 카테고리. 글 목록은 posts.js, 본문은 posts/<id>.md 에 있다. */
const CATS=[
 {id:'network',slug:'network',name:'네트워크',top:'mast',x:0.04,bw:0.072,bh:.52,
  desc:'HTTP와 캐시, 리다이렉션, API 설계. 요청이 서버에 닿기까지.'},
 {id:'cs',slug:'algo',name:'알고리즘',top:'flat',x:0.124,bw:0.064,bh:.4,
  desc:'프로그래머스와 백준 풀이. 스택, 그리디, DP, 그래프 탐색.'},
 {id:'db',slug:'db',name:'데이터베이스',top:'step',x:0.204,bw:0.102,bh:.6,
  desc:'쿼리, 인덱스, 정규화, 캐싱. 이 도시에서 제일 큰 건물이에요.'},
 {id:'spring',slug:'spring',name:'스프링',top:'dish',x:0.32,bw:0.072,bh:.46,
  desc:'매일 쓰는 걸 제대로 알기. 컨테이너, 트랜잭션, JPA.'},
 {id:'lang',slug:'kotlin',name:'Kotlin·Java',top:'spire',x:0.408,bw:0.055,bh:.68,
  desc:'Java에서 Kotlin으로 옮겨 가며 배운 문법과 습관.'},
 {id:'infra',slug:'infra',name:'인프라',top:'flat',x:0.48,bw:0.093,bh:.44,
  desc:'도메인 연결, 모니터링, 에러 알림. 서버를 띄우고 지켜보기.'},
 {id:'trouble',slug:'incident',name:'트러블슈팅·회고',top:'mast',x:0.592,bw:0.085,bh:.56,alert:true,
  desc:'프로젝트에서 실제로 터진 것들, 원인을 찾아간 과정, 그리고 회고.'},
 {id:'cert',slug:'cert',name:'자격증 공부',top:'step',x:.705,bw:.07,bh:.5,
  desc:'SAA, SQLP, CCNA. 시험 범위를 정리하고 헷갈린 개념을 다시 짚기.'},
 {id:'books',slug:'books',name:'책 읽기',top:'flat',x:.8,bw:.075,bh:.38,
  desc:'읽은 책에서 남은 문장과 생각. 개발 책도, 아닌 책도.'},
];
CATS.forEach(c=>{c.posts=(typeof POSTS!=='undefined'?POSTS:[]).filter(p=>p.cat===c.id).map(p=>({...p,date:p.date.replaceAll('-','.')}))});
/* 건물이 아닌 섹션: 홈 맨 아래 면접 질문 정리 */
const INTERVIEW={id:'interview',slug:'interview',name:'면접 질문 정리'};
/* 건물 위에 뜨는 경고 태그 */
const ALERTS=[
 {cat:'trouble',fx:.3,fy:.28,label:'OUT_OF_MEMORY'},
 {cat:'db',fx:.62,fy:.42,label:'SLOW_QUERY 412ms'},
];
