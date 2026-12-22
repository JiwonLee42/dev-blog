/* Dithered 3D cyber city (plain WebGL2, no library). Each front building = a category.
   장면을 작은 화면에 3D로 그린 뒤, 마지막에 5색 디더로 바꿔서 도트 느낌을 낸다.
   WebGL2가 없는 브라우저에서는 배경만 비고 간판과 패널은 그대로 동작한다. */
(()=>{
const city=document.getElementById('city'),cv=document.getElementById('cv');
const signsEl=document.getElementById('signs'),alertsEl=document.getElementById('alerts');
const panel=document.getElementById('panel');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const small=()=>innerWidth<760;

const FOV=.82,TAN=Math.tan(FOV/2);let PX=devicePixelRatio>=1.5?.5:1,SS=PX<1?(small()?1:1.5):2;   // 화각, 도트 크기(css px), 안티앨리어싱 배율
let W,H,w,h,mobile=null,boxes=[];
let hover=null,sel=null,mouse={x:.5,y:.5,in:false},drag=null,dragged=false,spin=0,spinT=0,lift=0;
let cam=null,camT=null,basis=null,t0=null,rise=reduce?1:0,flow=0,warp=0,warpT=9,tanV=TAN;
// ride: 0 = 골목 인트로에서 기다리는 중, 0~1 = 날아오르는 중, 1 = 도시. 같은 탭에서 다시 오면 바로 도시를 보여 준다
let ride=1;try{ride=reduce||sessionStorage.getItem('city-in')||scrollY>200?1:0}catch{}
if(ride)rise=reduce?1:0;let flying=false,skip=false,land=null,fl=0,way=null;   // fl: 날기 시작한 뒤 흐른 초, way: 비행 경로
const SPEED=1.4,DRIVE=7.8,AIR=[6.7,8.9],DOWN=[9.6,11.9];                                       // 도로를 달리는 시간, 항공뷰로 솟는 구간, 내려앉는 구간
const vel={};

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),mix=(a,b,k)=>a+(b-a)*k;
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const ease=k=>1-Math.pow(1-clamp(k,0,1),4);
const turn=(c,x,z,d)=>{const C=Math.cos(c.r),S=Math.sin(c.r)*d;return[x*C+z*S,z*C-x*S]};   // 건물이 돌아선 만큼 돌린다 (d=-1 이면 반대로)
const riseOf=c=>ease((rise-clamp((32-c.cz)/95,0,1)*.6-c.seed*.12)/.28);   // 앞에서 뒤로 물결치듯 솟는다 (셰이더 VS와 같은 식)
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---------- city layout (world units, y up, camera on +z) ---------- */
const BUILDING=0,PLAIN=1,GLOW=2,ALARM=3,BEAM=4,CODE=5,RACK=6,BOOK=7,DISK=8,SHADE=9;
const GATE=66;                                  // 인트로 골목 끝의 문. 골목은 도시 카메라보다 뒤쪽(+z)에 있다
let cyls=[],dyn=[],beams=[];                    // dyn: 매 프레임 위치를 계산하는 상자들 (t => 인스턴스)
const box=(x,y,z,sx,sy,sz,seed,lum,id,kind)=>boxes.push([x,y,z,sx,sy,sz,seed,lum,id,kind]);
const BRACES=['...##....##...','..##......##..','..##......##..','..##......##..','##..........##','..##......##..','..##......##..','..##......##..','...##....##...'];
const CHECK=['........#','.......##','#.....##.','##...##..','.##.##...','..###....','...#.....'];

/* 건물은 모두 같은 미래도시 타워이고, 주제는 옥상과 외벽의 작은 디테일로만 드러낸다.
   b(dx,y,dz, 폭,높이,깊이, 종류,밝기): 건물 바닥 가운데 기준, cy 는 원기둥 */
const TOUCH={
  // 안테나에서 신호가 퍼지고, 작은 빛이 다른 건물로 건너간다
  network(c,b,s){const top=c.h+2.6;
    for(let q=0;q<2;q++)for(let i=0;i<18;i++){const a=i/18*Math.PI*2;dyn.push(t=>{const k=(t*.3+q*.5)%1,R=.3+k*2.4;return[c.cx+Math.cos(a)*R,top,c.cz+Math.sin(a)*R,.14,.07,.14,s,(1-k)*.9,c.idx,GLOW]})}
    c.after=()=>CATS.filter(o=>o!==c).forEach((o,i)=>{for(let j=0;j<3;j++)dyn.push(t=>{const k=clamp(((t*.12+i*.37)%1)*2-j*.03,0,1),z=k>0&&k<1?.18-j*.05:0;
      return[mix(c.cx,o.cx,k),mix(top,o.tip,k)+Math.sin(k*Math.PI)*2.2,mix(c.cz,o.cz,k),z,z,z,0.1,.9-j*.2,-1,GLOW]})})},
  // 옥상에 정렬된 막대
  cs(c,b){for(let i=0;i<5;i++)b((i-2)*.42,c.h+.28,c.d*.2,.3,.3+i*.28,.3,PLAIN,.75)},
  // 옥상에 작은 디스크 더미
  db(c,b,s,cy){for(let k=0;k<3;k++)cy(0,c.h+1.8+k*.48,0,1.5,.38,1.5,DISK,.42)},
  // 위쪽을 감고 도는 스프링 모양 빛
  spring(c,b,s){const n=60;for(let i=0;i<n;i++){const a=i/n*4*Math.PI*2,y=c.h*(.62+.36*i/n);dyn.push(t=>[c.cx+Math.sin(a)*(c.w/2+.38),y+Math.sin(t*1.5)*.08*i/n,c.cz+Math.cos(a)*(c.d/2+.3),.2,.13,.2,s,.4+.5*Math.max(0,1-Math.abs((t*.25)%1.3-i/n)*7),c.idx,GLOW])}},
  // 외벽 한가운데에 흐르는 코드와 작은 중괄호
  lang(c,b,s,cy,glyph){b(0,c.h*.3,c.d/2+.05,c.w*.82,c.h*.5,.1,CODE,.12);glyph(BRACES,c.h*.83,.115,.9,c.d/2+.12)},
  // 외벽 아래쪽은 서버 랙, 옥상에는 냉각팬
  infra(c,b,s,cy){b(0,.3,c.d/2+.05,c.w*.86,c.h*.46,.1,RACK,.2);[-.75,.05].forEach(x=>cy(x,c.h+.28,.5,.62,.3,.62,PLAIN,.5))},
  // 한 층만 살짝 어긋나 있고 틈에서 빨간 불이 샌다. 가끔 지직거린다
  trouble(c,b,s){const y=c.h*.72;dyn.push(t=>{const g=Math.sin(t*1.1)>.9?Math.sin(t*47)*.22:0;return[c.cx+.2+g,y,c.cz,c.w+.12,c.h*.12,c.d+.12,s,.3,c.idx,BUILDING]});b(0,y-.09,0,c.w+.06,.09,c.d+.06,ALARM,1)},
  // 꼭대기에 합격 표시
  cert(c,b,s,cy,glyph){glyph(CHECK,c.h+2,.18,.9,0)},
  // 옥상에 꽂아 둔 책 몇 권
  books(c,b){[[-.8,1.2,.4],[-.42,.95,.24],[-.06,1.3,.5],[.3,1.05,.3]].forEach(([x,h,l],k)=>b(x,c.h+.28,.3,.32,h,1,BOOK,l,k*.13));b(.95,c.h+.28,.3,.8,.24,1,BOOK,.4,.6)},
};
/* 도시 뒤 큰길 끝의 거대한 탑과 그 둘레를 도는 빛의 고리 */
function mega(x,z,k){
  [[7,11],[5.2,10],[3.4,9],[1.8,6]].reduce((y,[w,h])=>{box(x,y*k,z,w*k,h*k,w*k,.5,.14,-1,BUILDING);box(x,(y+h)*k-.2,z,w*k+.5,.35,w*k+.5,.5,.6,-1,PLAIN);return y+h},0);
  box(x,36*k,z,.3,7*k,.3,.5,.8,-1,PLAIN);
  [[13,6.2,.22,.1],[23,4.9,-.3,.35],[31,3.4,.42,.62]].forEach(([y,R,v,hue])=>{const n=44;for(let i=0;i<n;i++)dyn.push(t=>{const a=i/n*Math.PI*2+t*v;return[x+Math.cos(a)*R*k,y*k+Math.sin(a*1)*.9*k,z+Math.sin(a)*R*k,.62*k,.2*k,.62*k,hue,i%11<8?.9:.35,-1,GLOW]})});
}
/* 건물 자리: [x, z, 높이, 돌아선 각도]. 일부러 간격도 줄도 맞추지 않는다. 고가도로(P)와 찻길이 지나는 자리는 비켜 둔다 */
const PLOT={
  wide:{network:[-18.5,-8.5,11.5,.34],cs:[-15,4.2,4.4,-.3],db:[-9.6,-3,9.2,.16],spring:[-4.6,4,5.4,-.42],lang:[-1.7,-9,14,-.12],infra:[9.4,-10.6,7.6,.4],trouble:[10.6,-1.6,10.4,-.26],cert:[18.6,-7.2,10.8,.22],books:[17,4.6,3.6,-.5]},
  tall:{network:[6.2,-4.2,6.4,-.3],cs:[-.9,1.4,3.4,.3],db:[-6,-10.4,10,.2],spring:[-5.6,-2.4,5.6,-.3],lang:[-.4,-12.2,10.6,-.14],infra:[5.6,3.9,3.6,.26],trouble:[7.2,-11,8.6,-.2],cert:[-.9,-5.6,7.2,-.34],books:[-4.8,5.6,2.4,.4]}};
/* 건물 사이를 휘어 지나 큰길 끝 탑까지 올라가는 빛의 고가도로 */
let road=null;
function buildRoad(){
  const P=mobile?[[9,1,18],[5,1.2,11.5],[2,1.6,6.5],[2,2,1.4],[2.7,2.4,-4],[3.5,3,-9.6],[3.2,3.8,-15.5],[-.4,5.6,-23],[4.4,8,-31],[1,13,-43]]
    :[[32,1.2,18],[20.5,1.6,11.4],[8.6,2.1,8],[3,2.5,2.8],[4.6,2.8,-4.6],[4.2,3.2,-11.5],[.4,4.6,-19.5],[6.4,7,-28.5],[-1.6,10,-38],[4.6,14.5,-48],[2.1,19,-56]];
  const at=u=>{const x=clamp(u,0,.99999)*(P.length-1),i=x|0,t=x-i,g=k=>P[clamp(k,0,P.length-1)],[a,b,c,d]=[g(i-1),g(i),g(i+1),g(i+2)];
    return[0,1,2].map(k=>.5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(3*b[k]-a[k]-3*c[k]+d[k])*t*t*t))};
  const N=360,half=mobile?.62:1.15,V=[];let len=0,prev=at(0);
  for(let i=0;i<=N;i++){const u=i/N,p=at(u),a=at(u-.006),b=at(u+.006),c=at(u+.03),d=at(u-.03);len+=Math.hypot(...p.map((v,k)=>v-prev[k]));prev=p;
    let tx=b[0]-a[0],tz=b[2]-a[2],l=Math.hypot(tx,tz)||1;tx/=l;tz/=l;
    const t1=Math.atan2(c[0]-p[0],-(c[2]-p[2])),t0=Math.atan2(p[0]-d[0],-(p[2]-d[2])),bank=clamp((t1-t0)*.55,-.5,.5);      // 굽은 곳에서는 안쪽으로 기운다
    for(const e of[-1,1])V.push(p[0]-tz*half*e*Math.cos(bank),p[1]-e*Math.sin(bank)*half,p[2]+tx*half*e*Math.cos(bank),e,len)}
  road={at,data:new Float32Array(V),n:(N+1)*2,len};
  // 비행 경로: 골목을 나와 도로에 올라타고 도로를 따라간다. 같은 빠르기로 달리게 길이로 다시 잰다
  const K=[[0,2.3,GATE+60],[0,2.3,GATE+36],[0,2.7,GATE+14],[0,3.4,GATE-9],...(mobile?[[4,4.4,36],[7.6,4.2,21]]:[[6,4.6,37],[10.4,4.6,20]])];
  for(let u=mobile?.13:.22;u<.86;u+=.07){const q=at(u);const n=Math.exp(-(((q[2]+(mobile?14.8:13.7))/3.5)**2));K.push([q[0],q[1]+mix(1.75,mobile?3.2:1.1,n),q[2]])}
  way=[];let run=0,pv=K[1];
  for(let i=1;i<K.length-2;i++)for(let j=0;j<24;j++){const t=j/24,[a,b,c,d]=[K[i-1],K[i],K[i+1],K[i+2]],q=[0,1,2].map(k=>.5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(3*b[k]-a[k]-3*c[k]+d[k])*t*t*t));run+=Math.hypot(...q.map((v,k)=>v-pv[k]));pv=q;way.push([run,q])}
  for(let i=1;i<(mobile?7:9);i++){const q=at(i/(mobile?8:10));box(q[0],0,q[2],.22,q[1]-.12,.22,.62,.26,-1,PLAIN)}
}
/* 인트로 골목: 양옆의 어두운 벽, 젖은 바닥, 끝에서 빛나는 문 모양 탑, 그 앞에 선 사람 */
let set=[],setDyn=[];
function buildAlley(){
  set=[];setDyn=[];const R=rng(21),G0=GATE,b=(x,y,z,sx,sy,sz,kind=PLAIN,lum=.3,q=.1)=>set.push([x,y,z,sx,sy,sz,q,lum,-1,kind]);const CY=.1,PK=.35,VI=.85;
  const wide=mobile?4.6:7;
  for(const side of[-1,1])for(let z=G0+42;z>G0+3;){const d=3+R()*2.6,h=15+R()*17,w=5,x=side*(wide+w/2+R()*1.3-(side>0?.8:0));z-=d/2;
    b(x,0,z,w,h,d-.12,BUILDING,.06+R()*.03,side<0?VI:CY);
    for(let k=0;k<3;k++){const y=3+R()*(h-6);b(x-side*(.5+R()*.7),y,z,w,.5+R()*1.6,d*(.5+R()*.4),PLAIN,.07+R()*.06,VI)}        // 튀어나온 발코니와 배관
    if(R()<.55)b(x-side*(w/2+.16),1,z+d*.3,.16,h*.8,.16,PLAIN,.1,VI);
    if(R()<.75){const y=2.6+R()*6,q=R()<.5?CY:PK,n=2+R()*3|0;for(let k=0;k<n;k++)b(x-side*(w/2+.75),y+k*.34,z,.07,.09,d*.55,GLOW,.95,q)}   // 나란한 네온관
    else b(x-side*(w/2+.8),4+R()*5,z,.1,1.6+R()*1.8,.8,CODE,.25,R()<.5?PK:CY);
    z-=d/2}
  // 문 모양 탑
  for(const i of[-1,1]){b(i*4.4,0,G0,3.6,7.4,5,BUILDING,.3,CY);b(i*2.62,0,G0+2.55,.16,7.4,.16,GLOW,.95,CY);b(i*6,2,G0+2.6,.14,14,.14,GLOW,.9,PK)}
  [[13,7.4,3],[10.4,10.4,4.2],[7.6,14.6,5.4],[5,20,5.6],[2.8,25.6,4]].forEach(([w,y,h],k)=>{b(0,y,G0,w,h,5-k*.6,BUILDING,.3,k%2?PK:CY);b(0,y+h-.12,G0,w+.6,.2,5.4-k*.6,PLAIN,.95,k%2?PK:CY)});
  b(0,7.4,G0+2.6,5.3,.16,.16,GLOW,.95,CY);b(0,11,G0+2.45,.22,20,.2,GLOW,.95,PK);b(0,29.6,G0,.2,7,.2,GLOW,.9,PK);
  for(let k=0;k<6;k++)for(const i of[-1,1])b(i*(.45+k*.42),16.4-k*.62,G0+2.3,.44,.5,.2,GLOW,.95,PK);                          // 가운데 화살 무늬
  for(let i=0;i<40;i++){const a=i/40*Math.PI*2;setDyn.push(t=>[Math.cos(a+t*.3)*8.4,18+Math.sin(a+t*.3)*.7,G0+Math.sin(a+t*.3)*8.4,.7,.16,.7,i%10<7?CY:PK,i%10<8?.9:.3,-1,GLOW])}
  // 전선
  for(let c=0;c<5;c++){const z=G0+12+c*6,y=11+R()*4,sag=1.4+R()*1.6;for(let i=0;i<34;i++){const u=i/33*2-1;b(u*(wide+1.5),y+u*(c%2?1.4:-1.2)+(u*u-1)*sag,z+u*1.6,(wide+1.5)/16,.07,.07,SHADE,0)}}
  // 오른쪽 단과 네온 테두리, 왼쪽 바닥의 빗금 불빛
  const px=mobile?.85:1.9,pw=mobile?3.4:6,x0=px-(mobile?.75:1.1);
  b(x0+pw/2,0,G0+24,pw,.28,16,PLAIN,.09,VI);b(x0,.28,G0+24,.09,.07,16,GLOW,.95,CY);b(x0+pw/2,.28,G0+32,pw,.07,.09,GLOW,.95,CY);b(x0+pw/2,.28,G0+16,pw,.07,.09,GLOW,.95,CY);
  b(x0-1.5,.02,G0+12,.09,.05,14,GLOW,.9,CY);b(-x0-.9,.02,G0+12,.09,.05,18,GLOW,.9,PK);
  for(let k=0;k<5;k++)b((mobile?-2.9:-5.4)+k*.42,.02,G0+26-k*.5,.13,.05,5.2,GLOW,.9,PK);
  // 사람: 등에 작은 불빛이 있는 긴 코트
  const man=(x,y,z,k,mark)=>{const p=(dx,dy,w,h,d,dz=0)=>b(x+dx*k,y+dy*k,z+dz*k,w*k,h*k,d*k,SHADE,0);
    p(-.1,0,.12,.55,.16);p(.1,0,.12,.55,.16);p(0,.4,.44,.2,.26);p(0,.58,.38,.24,.24);p(0,.8,.32,.26,.22);p(0,1.04,.4,.22,.24);p(0,1.24,.5,.1,.24);     // 다리, 아래로 퍼지는 코트, 어깨
    p(-.25,.72,.1,.54,.14);p(.25,.72,.1,.54,.14);p(0,1.34,.1,.08,.12);p(0,1.4,.2,.24,.22);p(0,1.6,.24,.06,.26);
    if(mark){b(x,y+1.08*k,z+.13*k,.13*k,.13*k,.03,GLOW,.95,PK);b(x-.13*k,y+1.47*k,z,.04*k,.11*k,.1*k,GLOW,.95,CY);b(x+.13*k,y+1.47*k,z,.04*k,.11*k,.1*k,GLOW,.95,CY)}};
  man(mobile?.72:px-.1,.28,G0+28,1.3,true);man(-1.7,0,G0+18,1.05,false);man(-1.05,0,G0+17.6,.98,false);man(1.3,0,G0+9,1,false);
  // 골목 위를 지나는 비행체
  for(let i=0;i<9;i++){const y=8+R()*9,z=G0+5+R()*14,v=(1.2+R()*2)*(i%2?1:-1),o=R()*30,q=i%3?CY:PK;setDyn.push(t=>{const x=((o+v*t)%30+30)%30-15;return[x,y+Math.sin(t+o)*.15,z,.95,.2,.4,q,.0,-1,SHADE]});setDyn.push(t=>{const x=((o+v*t)%30+30)%30-15;return[x-Math.sign(v)*.6,y+.04+Math.sin(t+o)*.15,z,.34,.11,.2,q,.95,-1,GLOW]})}
}
function layout(){
  buildAlley();
  mobile=small();boxes=[];cyls=[];dyn=[];beams=[];const R=rng(7);
  CATS.forEach((c,i)=>{
    [c.cx,c.cz,c.h,c.r]=PLOT[mobile?'tall':'wide'][c.id];
    const s=R()*.8;c.seed=s;c.idx=i;c.tip=0;
    const put=list=>(dx,y,dz,sx,sy,sz,kind=PLAIN,lum=.3,ds=0)=>{list.push([c.cx+dx,y,c.cz+dz,sx,sy,sz,s+ds*.2,lum,i,kind]);c.tip=Math.max(c.tip,y+sy)};
    const b=put(boxes),cy=put(cyls),glyph=(rows,y,px,lum,dz=0)=>rows.forEach((row,r)=>[...row].forEach((ch,k)=>ch==='#'&&b((k-(row.length-1)/2)*px,y+(rows.length-1-r)*px,dz,px,px,.16,PLAIN,lum)));
    const bw=c.w=1.6+c.bw*17,d=c.d=2.3+(i*37%10)*.08,bh=c.h,top=(dx,y,dz,sx,sy,sz,kind=PLAIN,lum=.3)=>b(dx,bh+y,dz,sx,sy,sz,kind,lum);
    b(0,0,0,bw,bh,d,BUILDING,.27);b(0,0,0,bw+.5,.28,d+.5,PLAIN,.34);
    [[-1,1],[1,1],[1,-1],[-1,-1]].forEach(([x,z])=>b(x*bw/2,.28,z*d/2,.09,bh-.28,.09,PLAIN,.72));        // 모서리 네온
    b(0,bh-.16,0,bw+.2,.08,d+.2,PLAIN,.4);b(0,bh-.04,0,bw+.12,.1,d+.12,PLAIN,.5);                       // 옥상 처마
    if(c.top==='mast'){top(0,0,0,1,.45,1);top(0,.45,0,.12,2,.12,PLAIN,.6);top(0,2.45,0,.26,.26,.26,GLOW,1)}
    if(c.top==='step'){top(0,0,0,bw*.74,1,d*.74,BUILDING);top(0,1,0,bw*.42,.8,d*.42)}
    if(c.top==='spire'){for(let k=0;k<5;k++)top(0,k*.5,0,bw*(.7-k*.14),.5,d*(.7-k*.14));top(0,2.5,0,.1,1.3,.1,PLAIN,.7)}
    if(c.top==='dish'){top(-bw*.25,0,0,.7,.55,.9);top(bw*.2,0,0,.16,.7,.16);top(bw*.2,.7,.1,1.1,.14,1.1,PLAIN,.5);top(bw*.2,.84,.1,.14,.4,.14,GLOW,1)}
    if(c.top==='flat')top(0,0,0,bw*.9,.28,d*.9);
    TOUCH[c.id](c,b,s,cy,glyph);
  });
  buildRoad();
  CATS.forEach(c=>{if(c.after){c.after();delete c.after}});
  ALERTS.forEach(a=>{const c=CATS.find(k=>k.id===a.cat);a.p=[c.cx+(a.fx-.5)*c.w,c.h*(1-a.fy),c.cz+c.d/2+.05];a.c=c;box(a.p[0],a.p[1]-.17,a.p[2],.42,.34,.14,c.seed,1,c.idx,ALARM);const w=turn(c,a.p[0]-c.cx,a.p[2]-c.cz,1);a.p[0]=c.cx+w[0];a.p[2]=c.cz+w[1]});
  // 뒤와 옆을 채우는 이름 없는 건물들. 카테고리 건물 앞과 가운데 큰길은 비워 둔다
  const inner=mobile?8:20.5,back=mobile?-15.5:-11;
  const rail=mobile?-14.8:-13.7,parks=mobile?[[-13,-26,7,6],[12,-36,8,7]]:[[-21,-27,10,8],[22,-33,13,9],[-14,-48,9,8]];
  {const way=Array.from({length:120},(_,i)=>road.at(i/119));
  for(let gz=9;gz>-125;gz-=3.5)for(let gx=-74;gx<=74;gx+=3.2){
    const x=gx+(R()-.5)*.7,z=gz+(R()-.5)*.6;
    if(gz>back&&Math.abs(gx)<inner+2.5||gz>6&&Math.abs(gx)<30||Math.abs(gx-2.1)<2.6||Math.abs(gz-rail)<1.9||(gx+80)%16<2.6||R()<.06)continue;
    if(way.some(q=>Math.hypot(q[0]-x,q[2]-z)<2.3)||parks.some(q=>Math.abs(q[0]-x)<q[2]/2+1.4&&Math.abs(q[1]-z)<q[3]/2+1.4))continue;
    const far=clamp((back-gz)/70,0,1),tall=R()<.13,h=tall?5+R()*R()*13:.7+R()*R()*3.6,w=1.7+R()*.9,d=1.8+R()*.9,q=R()*.9;
    box(x,0,z,w,h,d,q,.1+R()*.08,-1,BUILDING);
    if(R()<.4)box(x+(R()-.5)*.6,h,z,w*.5,.3+R()*.8,d*.5,q,.16,-1,BUILDING);
    if(tall){box(x,h,z,w+.12,.14,d+.12,q,.85,-1,PLAIN);if(R()<.6)box(x+(R()<.5?-1:1)*(w/2+.06),h*.25,z+d/2,.16,h*.7,.16,q,.9,-1,PLAIN);if(R()<.45)box(x,h*.35,z+d/2+.08,w*.62,h*.5,.1,q,.25,-1,CODE)}
    else if(R()<.16)box(x,h*.25,z+d/2+.07,w*(.3+R()*.5),.22+R()*.5,.1,q,.9,-1,PLAIN);
  }}
  // 불빛으로 윤곽만 그린 공원
  parks.forEach(([x,z,w,d],i)=>{[[0,-d/2,w,.14],[0,d/2,w,.14],[-w/2,0,.14,d],[w/2,0,.14,d],[0,0,w*.5,.12],[-w*.25,0,.12,d*.5],[w*.25,0,.12,d*.5]].forEach(([dx,dz,sx,sz])=>box(x+dx,.02,z+dz,sx,.08,sz,i%2?.1:.5,.75,-1,PLAIN))});
  if(mobile)mega(1,-44,.8);else mega(2.1,-58,1.15);
  // 전광판: 옆 건물에 붙은 커다란 홀로그램 화면
  (mobile?[[-10,-19,8,2.6,5]]:[[-14.5,-15.5,10,3,6],[17,-16,8.5,4.2,3.6],[-25,-12,7,3.2,4.4],[27,-15,9,2.8,6]]).forEach(([x,z,y,w,h],i)=>{box(x,y,z,w,h,.12,[.3,.6,.1,.72][i],.3,-1,CODE);box(x,y-.12,z,w+.2,.12,.2,.3,.8,-1,PLAIN);box(x,y+h,z,w+.2,.12,.2,.3,.8,-1,PLAIN)});
  // 도시를 가로지르는 고가 레일과 열차
  {const z=mobile?-14.8:-13.7,y=mobile?4.5:5.6;box(0,y,z,150,.16,.5,.1,.5,-1,PLAIN);for(let x=-60;x<=60;x+=7.5)box(x,0,z,.18,y,.18,.1,.24,-1,PLAIN);
    for(let i=0;i<9;i++)dyn.push(t=>[((t*13-i*2.3+75)%170+170)%170-85,y+.2,z,2.1,.75,.7,.1,i?.68:.95,-1,GLOW])}
  // 이름 있는 건물 사이에 낀 낮은 건물들. 크기도 방향도 제각각이다
  {const way=Array.from({length:70},(_,i)=>road.at(i/69)),put=[];
    for(let n=0;n<900&&put.length<(mobile?22:58);n++){const x=(R()*2-1)*(mobile?10:25),z=back+(8.5-back)*R(),w=1.3+R()*1.7;
      if(CATS.some(c=>Math.hypot(c.cx-x,c.cz-z)<c.w*.62+w*.8+.5)||way.some(q=>Math.hypot(q[0]-x,q[2]-z)<w*.7+(mobile?.9:1.5))||put.some(q=>Math.hypot(q[0]-x,q[1]-z)<(q[2]+w)*.62)||(mobile?[8.2]:[7,1,-5.4]).some(l=>Math.abs(l-z)<w*.5+.5)||!mobile&&Math.abs(x-2.1)<w*.5+.7)continue;
      put.push([x,z,w]);const h=(z>2?.7:1.1)+R()*R()*(z>2?2.2:5.5),d=1.3+R()*1.5,q=R()*.9,l=.1+R()*.07;box(x,0,z,w,h,d,q,l,-1,BUILDING);
      if(R()<.6)box(x+w*.12,h,z,w*.5,.25+R()*.9,d*.5,q,l+.05,-1,BUILDING);if(R()<.3)box(x-w*.2,h,z,.08,.8+R()*1.4,.08,q,.4,-1,PLAIN)}}
  // 도로를 달리는 불빛, 건물 사이를 서로 다른 높이로 나는 비행체(가까운 것은 크고 빠르게)
  const wrap=v=>((v%110)+110)%110-55,mover=(along,lane,y,o,v,L,T,lum,bob)=>dyn.push(t=>{const p=wrap(o+v*t),h=y+Math.sin(t*.7+o)*bob;return along?[p,h,lane,L,T,.18,v>0?.1:.6,lum,-1,GLOW]:[lane,h,p-30,.18,T,L,v>0?.1:.6,lum,-1,GLOW]});
  const xs=mobile?[8.2,8.2,-8]:[7,1,-5.4],zs=mobile?[-9.6,10]:[-20.6,2.1,2.1,2.1,20.6];
  for(let i=0;i<(mobile?26:44);i++){const along=R()<.55,dir=R()<.5?1:-1,lane=along?xs[R()*xs.length|0]:zs[R()*zs.length|0];mover(along,lane+dir*.3,.12,R()*110,(2.5+R()*4)*dir,1.1,.12,dir>0?.95:.6,0)}
  for(let i=0;i<(mobile?8:18);i++){const along=R()<.7,dir=R()<.5?1:-1,near=i%4===0;
    mover(along,along?(near?7+R()*4:(mobile?[-8,-17,-22,-27]:[1,-5.4,-15.5,-22])[R()*4|0]):(mobile?0:2.1)+(R()-.5)*3,near?3+R()*4:5+R()*11,R()*110,(near?7+R()*4:3+R()*4)*dir,.75,.18,dir>0?.95:.6,.25)}
  if(!reduce)(mobile?[[-6,-24],[9,-34]]:[[-24,-22],[-4,-34],[27,-30]]).forEach(([x,z],i)=>beams.push(t=>[x,4,z,1,34,1,Math.sin(t*.22+i*2.1)*16,1,-1,BEAM]));
}

/* ---------- camera ---------- */
function home(){
  if(mobile)return{x:.1,y:3.2,z:-3.5,yaw:-.14,pitch:.56,dist:Math.max(27,9.6/(TAN*W/H)),sx:0,sy:-.46};
  return{x:.4,y:3,z:-3,yaw:-.1,pitch:.5,dist:Math.max(22,25.5/(TAN*W/H)),sx:0,sy:-.52};
}
function focus(c){
  // 다른 건물에 가리지 않는 쪽에서 비스듬히 본다
  const dist=mobile?c.h*1.2+11:c.h*.95+8.5,clear=y=>Math.min(...CATS.filter(o=>o!==c&&o.h>c.h*.3).map(o=>{const dx=Math.sin(y),dz=Math.cos(y),px=o.cx-c.cx,pz=o.cz-c.cz,t=clamp(px*dx+pz*dz,0,dist);return t<=0?9:Math.hypot(px-dx*t,pz-dz*t)-o.w*.6}),2.2);
  const yaw=[.5,-.5,.7,-.7,.3,-.3].map(o=>c.r+o).reduce((a,y)=>clear(y)>clear(a)+.15?y:a);
  if(mobile)return{x:c.cx,y:c.h*.55,z:c.cz,yaw,pitch:.3,dist,sx:0,sy:.5};
  return{x:c.cx,y:c.h*.52,z:c.cz,yaw,pitch:.24,dist,sx:-.3,sy:-.06};
}
const onWay=d=>{let i=way.findIndex(w=>w[0]>d);if(i<0)return way[way.length-1][1];if(!i)return way[0][1];const a=way[i-1],b=way[i],k=(d-a[0])/(b[0]-a[0]||1);return a[1].map((v,n)=>mix(v,b[1][n],k))};
// 비행 중의 카메라: 도로 주행 → 높이 솟아 내려다보는 항공뷰 → 평소 자리(home)
function flight(t,hm){
  const L=way[way.length-1][0],x=clamp(fl/DRIVE,0,1),d=(L-10)*(x<.18?x*x/.36:x-.09)/.91,q=onWay(d),n=onWay(d+10),sway=1-smooth(0,25,d),nl=n.map((v,i)=>v-q[i]);
  nl[1]-=smooth(45,75,d)*1.1;nl[0]-=cam.mx*.5*sway;const m=Math.hypot(...nl);
  let c={e:[q[0]+(cam.mx*1.5+Math.sin(t*.4)*.12)*sway,q[1]-cam.my*.7*sway,q[2]],f:nl.map(v=>v/m),sx:0,sy:mix(-.34,-.12,smooth(40,70,d)),dist:hm.dist};
  const k1=smooth(...AIR,fl),k2=smooth(...DOWN,fl),yaw=mix(.5,-.1,smooth(AIR[0],DOWN[1],fl)),pt=1.08,air={e:[1+Math.sin(yaw)*22,mobile?62:50,-14+Math.cos(yaw)*22],f:[-Math.sin(yaw)*Math.cos(pt),-Math.sin(pt),-Math.cos(yaw)*Math.cos(pt)],sx:0,sy:0,dist:mobile?62:50};
  c=blend(blend(c,air,k1),hm,k2);c.d=d;c.k1=k1;c.k2=k2;return c;
}
const blend=(a,b,k)=>{const v=(p,q)=>p.map((z,i)=>mix(z,q[i],k)),f=v(a.f,b.f),m=Math.hypot(...f)||1;return{e:v(a.e,b.e),f:f.map(z=>z/m),sx:mix(a.sx,b.sx,k),sy:mix(a.sy,b.sy,k),dist:mix(a.dist,b.dist,k)}};
function stepCamera(t,dt){
  const k=reduce?1:1-Math.exp(-dt*3.6);
  // 스프링(튕김 없음)으로 움직여서 출발과 도착이 모두 부드럽다
  for(const key in camT){if(reduce){cam[key]=camT[key];continue}const o=4.4;vel[key]=(vel[key]||0)+((camT[key]-cam[key])*o*o-2*o*(vel[key]||0))*dt;cam[key]+=vel[key]*dt}
  warpT+=dt;if(flying&&ride<1)fl+=dt*SPEED;
  warp=reduce?0:Math.max(Math.sin(clamp(warpT/1.15,0,1)*Math.PI),ride<1&&!land?smooth(0,1.2,fl)*(1-smooth(2,3.4,fl)*.6)*(1-smooth(AIR[0]-.4,AIR[1]-.8,fl))*.9:0);
  tanV=TAN*(1+warp*.28);flow+=dt*(1+warp*3.2);
  spin=mix(spin,spinT,reduce?1:1-Math.exp(-dt*7));
  const free=sel?.35:1,mx=reduce||drag?0:(mouse.x-.5),my=reduce||drag?0:(mouse.y-.5);
  cam.mx=mix(cam.mx||0,mx,k*.7);cam.my=mix(cam.my||0,my,k*.7);
  const idle=reduce?0:Math.sin(t*.13)*.05,intro=0;
  const yaw=cam.yaw+spin+(cam.mx*-.5+idle)*free-intro*.5;
  const pitch=clamp(cam.pitch+cam.my*.2*free+intro*.35+lift*.55-(sel&&!mobile?warp*.08:0),.05,1.3),dist=cam.dist*(1+intro*.35);
  let f=[-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)],e=[cam.x-f[0]*dist,cam.y-f[1]*dist,cam.z-f[2]*dist];
  let sx=cam.sx,sy=cam.sy,far=dist;
  if(ride<1){
    const hm={e,f,sx,sy,dist},gate=45;let c;
    if(land){land.k=Math.min(1,land.k+dt/1.5);c=blend(land,hm,smooth(0,1,land.k));ride=Math.max(ride,mix(.6,1,land.k))}
    else{c=flight(t,hm);
      if(flying)ride=c.k2>0?mix(.8,1,clamp((fl-DOWN[0])/(DOWN[1]-DOWN[0]),0,1)):c.d<gate?Math.max(1e-4,.56*c.d/gate):mix(.56,.8,clamp((c.d-gate)/60,0,1));
      if(skip&&c.d>gate+4)land={...c,k:0}}
    ({e,f,sx,sy}=c);far=c.dist;
  }
  const yw=Math.atan2(-f[0],-f[2]);
  const r=[Math.cos(yw),0,-Math.sin(yw)],u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  basis={f,r,u,e,dist:far,a:W/H,sx,sy};
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function viewProj(){
  const{f,r,u,e,a,sx,sy}=basis,n=.5,q=260,A=1/(tanV*a),B=1/tanV,C=(q+n)/(q-n),D=-2*q*n/(q-n);
  const m=new Float32Array(16),tr=-dot(r,e),tu=-dot(u,e),tf=-dot(f,e);
  for(let i=0;i<3;i++){m[i*4]=A*r[i]+sx*f[i];m[i*4+1]=B*u[i]+sy*f[i];m[i*4+2]=C*f[i];m[i*4+3]=f[i]}
  m[12]=A*tr+sx*tf;m[13]=B*tu+sy*tf;m[14]=C*tf+D;m[15]=tf;return m;
}
function project(x,y,z){const{f,r,u,e,a,sx,sy}=basis,d=[x-e[0],y-e[1],z-e[2]],k=Math.max(.1,dot(d,f));
  return[(dot(d,r)/(k*tanV*a)+sx+1)*W/2,(1-dot(d,u)/(k*tanV)-sy)*H/2,k]}
function ray(mx,my){const{f,r,u,a,sx,sy}=basis,X=(mx*2-1-sx)*tanV*a,Y=(1-my*2-sy)*tanV;const d=f.map((v,i)=>v+r[i]*X+u[i]*Y),l=Math.hypot(...d);return d.map(v=>v/l)}
function pick(mx,my){
  if(!basis)return null;const dw=ray(mx,my),ew=basis.e;let best=null,bt=1e9;
  for(const c of CATS){const[dx,dz]=turn(c,dw[0],dw[2],-1),[ex,ez]=turn(c,ew[0]-c.cx,ew[2]-c.cz,-1),d=[dx,dw[1],dz],e=[c.cx+ex,ew[1],c.cz+ez];const lo=[c.cx-c.w/2-.2,0,c.cz-c.d/2-.2],hi=[c.cx+c.w/2+.2,c.tip,c.cz+c.d/2+.2];let a=0,b=1e9;
    for(let i=0;i<3;i++){const p=(lo[i]-e[i])/d[i],q=(hi[i]-e[i])/d[i];a=Math.max(a,Math.min(p,q));b=Math.min(b,Math.max(p,q))}
    if(a<b&&a<bt){bt=a;best=c}}
  return best;
}

/* ---------- WebGL ---------- */
const VS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 iP;layout(location=3)in vec3 iS;layout(location=4)in vec4 iD;
uniform mat4 uM;uniform vec4 uR[9];uniform float uRise,uFlip;out vec3 vL,vN,vW;flat out vec3 vS;flat out vec4 vD;
void main(){float cz=iD.z>-.5?uR[int(iD.z+.5)].y:iP.z;float k=1.-pow(1.-clamp((uRise-clamp((32.-cz)/95.,0.,1.)*.6-iD.x*.12)/.28,0.,1.),4.);vL=aP*iS;vN=aN;vS=iS;vD=iD;vW=vec3(iP.x+vL.x,(iP.y+vL.y)*k,iP.z+vL.z);
if(iD.w>3.5&&iD.w<4.5){vL=aP;vW=iP+vec3(aP.x*(.3+aP.y*4.)+iD.x*aP.y,aP.y*iS.y*k,aP.z*.2);}
if(iD.z>-.5){vec4 q=uR[int(iD.z+.5)];vec2 a=vW.xz-q.xy;vW.xz=q.xy+vec2(a.x*q.z+a.y*q.w,a.y*q.z-a.x*q.w);}
gl_Position=k<.004?vec4(2.,2.,2.,1.):uM*vec4(vW.x,vW.y*uFlip,vW.z,1.);}`;      // 아직 안 솟은 건물은 그리지 않는다
const COMMON=`#version 300 es
precision highp float;uniform vec3 uEye,uLamp;uniform float uT,uDist,uLampOn;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fog(vec3 p){return 1.-exp(-max(0.,distance(p,uEye)-uDist*.95)*.019);}
uniform vec3 uC[9];
// 네온은 하늘, 분홍, 보라로만 쓴다
vec3 neon(float s){int i=int(clamp(s*4.5,0.,3.99));return i==0?vec3(.25,.86,1.):i==1?vec3(1.,.26,.78):i==2?vec3(1.,.32,.7):vec3(.55,.45,1.);}
uniform float uAlley;
vec3 haze(vec3 p){vec3 c=mix(vec3(.3,.12,.38),vec3(.1,.08,.26),smoothstep(0.,26.,p.y));return mix(c,mix(vec3(.3,.36,.92),vec3(.72,.26,.8),smoothstep(2.,24.,p.y)),uAlley);}
float lamp(vec3 p){vec3 d=p-uLamp;return uLampOn*exp(-dot(d,d)*.022);}
`;
const FS=COMMON+`in vec3 vL,vN,vW;flat in vec3 vS;flat in vec4 vD;uniform float uHover,uSel,uFlip;out vec4 o;
void main(){
  float id=vD.z,kind=vD.w,cat=step(-.5,id),hot=cat*step(abs(id-uSel),.5),hov=cat*step(abs(id-uHover),.5);
  float dim=uSel>-.5?mix(.5,1.,hot):1.;
  vec3 T=id>-.5?uC[int(id+.5)]:neon(vD.x),K=id>-.5?mix(vec3(.6,.6,1.),T,.6):vec3(.66,.52,1.);
  if(kind>8.5){o=vec4(vec3(.05,.04,.12)+vec3(.3,.25,.6)*step(.5,vN.y)*.35,1.);return;}
  if(kind>3.5&&kind<4.5){float a=(1.-smoothstep(.1,.5,abs(vL.x)))*(1.-vL.y)*.2*step(0.,uFlip);if(abs(vN.z)<.5)discard;o=vec4(.5,.95,1.,a);return;}
  if(kind>2.5&&kind<3.5){float b=step(-.4,sin(uT*4.+id));o=vec4(vec3(1.,.27,.2)*(.3+.44*b)*dim,1.);return;}
  if(kind>1.5&&kind<2.5){float b=vD.y>.99?.45+.55*step(0.,sin(uT*3.3+vD.x*30.)):1.;o=vec4(T*vD.y*b*dim*mix(1.,.35,fog(vW)),1.);return;}
  // 면마다 밝기를 다르게: 옆면은 어둡게, 윗면은 밝게
  float glow=0.;float face=vN.y>.5?1.75:abs(vN.x)>.5?(vN.x>0.?.42:.62):1.;
  float lum=vD.y*face*(1.+hot*.45+hov*.4)+lamp(vW)*(.12+.2*max(0.,dot(vN,normalize(uLamp-vW))));
  if(kind>7.5&&abs(vN.y)<.5)lum=vD.y*(.72+.45*vN.z-.3*vN.x)*(1.+hot*.45+hov*.4)+lamp(vW)*.2;
  lum*=mix(.55,1.,smoothstep(0.,3.,vW.y));
  vec2 q=abs(vN.y)>.5?vL.xz:abs(vN.x)>.5?vL.zy:vL.xy;vec2 half_=abs(vN.y)>.5?vS.xz*.5:vec2(abs(vN.x)>.5?vS.z:vS.x,vS.y)*.5;
  vec2 c=abs(vN.y)>.5?q:vec2(q.x,q.y-half_.y);vec2 ed=half_-abs(c),fw=fwidth(c);
  float e=max(1.-smoothstep(.04,.04+fw.x*1.5,ed.x),1.-smoothstep(.04,.04+fw.y*1.5,ed.y));
  if(kind>7.5)e=1.-smoothstep(.05,.05+fw.y*1.5,ed.y);
  float el=e*(.13+.25*max(hot,hov))*mix(.35,1.,cat);lum+=el;glow=max(glow,step(.1,el));if(kind>.5&&kind<1.5&&vD.y>.45)glow=1.;
  if(kind<.5&&abs(vN.y)<.5){
    vec2 cell=vec2(.46,.62),n=max(vec2(1.),floor((half_*2.-vec2(.3,.5))/cell));vec2 g=(c+n*cell*.5)/cell,ci=floor(g),f=fract(g);
    if(all(greaterThanEqual(ci,vec2(0.)))&&all(lessThan(ci,n))){
      float r=hash(ci+floor(vD.x*977.)+abs(vN.x)*37.),blink=step(.965,r)*step(.3,sin(uT*5.+r*900.));
      float lit=step(1.-mix(.3,.4,cat)-hov*.25-hot*.42,r);lit=abs(lit-blink);
      vec2 w=fwidth(g);vec2 m=smoothstep(vec2(.2)-w,vec2(.2)+w,f)*(1.-smoothstep(vec2(.78)-w,vec2(.78)+w,f));
      float far=smoothstep(.5,1.4,max(w.x,w.y));float win=mix(m.x*m.y,.32,far);
      float on=mix(.46,.64,cat)+.3*hash(ci+7.)+hot*.2;
      // 가까이서만 보이는 세부: 벽기둥, 층 이음매, 창턱, 창틀, 창살, 반쯤 내린 블라인드, 방 안의 빛
      vec2 near=1.-smoothstep(vec2(.05),vec2(.16),w);float nr=min(near.x,near.y),nb=1.-smoothstep(.028,.07,max(w.x,w.y)),h2=hash(ci+19.),h3=hash(ci.yx+41.);vec2 iq=clamp((f-.2)/.58,0.,1.);
      float pier=smoothstep(.36,.46,abs(f.x-.5))*near.x,seam=(1.-smoothstep(.0,.05+w.y,min(f.y,1.-f.y)))*near.y,band=step(mod(ci.y,5.),.5)*step(f.y,.14)*near.y;
      lum*=1.+pier*.28-seam*.4+band*.7;
      float sill=step(.1,f.y)*step(f.y,.17)*step(.14,f.x)*step(f.x,.84)*nr;lum+=sill*(.1+.12*lit);
      float bar=max(1.-smoothstep(.03,.03+w.x*2.4,abs(iq.x-.5)),step(.5,h2)*(1.-smoothstep(.03,.03+w.y*2.4,abs(iq.y-.62))));
      float rim=1.-smoothstep(.04,.1,min(min(iq.x,1.-iq.x),min(iq.y,1.-iq.y)));
      float blind=step(.55,h3)*step(1.-h2*.65,iq.y)*(.55+.25*step(.5,fract(iq.y*7.)));
      float room=(.8+.34*iq.y)*(1.-.22*step(.7,h2)*step(abs(iq.x-.3-.4*h3),.13)*step(iq.y,.55));
      float pane=on*(abs(vN.x)>.5?.82:1.)*mix(1.,room*(1.-blind*.5*nb)*(1.-.62*bar*nb)*(1.-.4*rim*nb)*1.12,nr);
      float dark=lum*(.5+nr*(.35*step(abs(iq.x-iq.y*.6-.2),.09)+.3*rim));
      lum=mix(lum,lit>.5?pane:dark,win);glow=max(glow,lit*win);
    }
    float px=max(fw.x,fw.y);lum*=1.-.35*(1.-smoothstep(0.,.35,half_.y-c.y))*(1.-smoothstep(.05,.2,px));      // 처마 밑 그늘
    float sw=mod(uT*1.7+vD.x*40.,vS.y+5.)-2.;lum+=cat*(.1+.3*max(hot,hov))*(1.-smoothstep(0.,.14,abs(vL.y-sw)));
  }
  if(kind<.5&&vN.y>.5){                                  // 옥상: 난간 안쪽 선, 바닥 판, 환풍구
    float px=max(fw.x,fw.y),nr=1.-smoothstep(.04,.14,px),in_=min(ed.x,ed.y);vec2 g=abs(fract(c/.5)-.5)*.5;
    lum*=1.-nr*(.35*(1.-smoothstep(.012,.012+px,abs(in_-.16)))+.16*(1.-smoothstep(.01,.01+px,min(g.x,g.y))));
    vec2 vc=floor(c/.5),vf=abs(fract(c/.5)-.5);float vent=step(.8,hash(vc+floor(vD.x*500.)))*step(.3,in_)*step(max(vf.x,vf.y),.3);
    lum*=1.+nr*vent*(.35-.7*step(.5,fract(c.y/.07)));
  }
  if(kind>4.5&&abs(vN.y)<.5){glow=1.;
    float act=.12+.3*max(hot,hov);vec2 p=vec2(c.x,c.y)+half_;
    if(kind<5.5){                                      // 코드: 들여쓰기가 있는 줄이 위로 흐른다
      float v=p.y-uT*.45,row=floor(v/.5),fy=fract(v/.5),h1=hash(vec2(row,3.)),x=p.x-.28,ind=floor(h1*3.)*.32,len=.5+hash(vec2(row,9.))*1.5;
      float tok=step(.18,hash(vec2(floor(x/.2),row)));float on=step(ind,x)*step(x,min(ind+len,half_.x*2.-.55))*tok*step(.12,h1);
      float w=fwidth(v/.5);float m=smoothstep(.22-w,.22+w,fy)*(1.-smoothstep(.72-w,.72+w,fy));lum=mix(lum,.62+.3*step(.6,hash(vec2(row,floor(x/.6))))+act*.4,on*mix(m,.45,smoothstep(.5,1.4,w)));
    }else if(kind<6.5){                                // 서버 랙: 유닛마다 작은 불이 깜빡인다
      float v=p.y/.44,row=floor(v),fy=fract(v),x=p.x-.14,cx=floor(x/.17);lum*=mix(.45,1.25,step(.16,fy));
      float led=step(0.,x)*step(x,half_.x*2.-.3)*step(.4,fy)*step(fy,.75)*step(.2,fract(x/.17));float r=hash(vec2(cx,row)+vD.x*50.);
      lum=mix(lum,.55+.45*step(0.,sin(uT*(2.+r*9.)+r*40.)),led*step(.45-act,r));
    }else if(kind<7.5){                                // 책: 앞은 책등의 띠, 옆은 종이 결
      vec2 a=half_*2.;bool tall=a.y>a.x;float u=tall?p.y/a.y:p.x/a.x,vv=tall?p.x/a.x:p.y/a.y;
      if(abs(vN.x)>.5&&!tall||abs(vN.x)>.5&&tall&&false){float pg=step(.14,vv)*step(vv,.86);lum=mix(lum,.5+.2*step(.5,fract(p.y/.13)),pg);}
      else{float band=step(abs(u-.1),.025)+step(abs(u-.9),.025);float ttl=step(.28,u)*step(u,.7)*step(.36,vv)*step(vv,.64)*step(.25,hash(vec2(floor(u*16.),vD.x*99.)));lum=max(lum,(band*.7+ttl*.85)*(1.+act*.3));}
    }else{                                             // 디스크: 둘레의 표시등과 도는 읽기 헤드
      float ang=atan(vN.x,vN.z),x=ang*vS.x*.5/.3,cx=floor(x),r=hash(vec2(cx,floor(vW.y*1.3)));float y=vL.y/vS.y;
      float led=step(.3,fract(x))*step(.2,y)*step(y,.42);lum=mix(lum,.45+.5*step(-.2,sin(uT*(1.+r*6.)+r*50.)),led*step(.4-act,r));
      float hd=abs(mod(ang-uT*1.1-vS.y*0.-floor(vW.y)*1.7+3.1416,6.2832)-3.1416);lum+=(.4+act)*(1.-smoothstep(0.,.5,hd))*step(.55,y)*step(y,.8);
    }
  }
  vec3 col=mix(mix(K,T,glow)*lum*dim,haze(vW),fog(vW)*mix(1.,.6,glow*(1.-cat)));
  if(uFlip<0.)col*=exp(-vW.y*.13);
  o=vec4(col,1.);
}`;
const VG=`#version 300 es
uniform mat4 uM;out vec3 vW;const vec2 P[4]=vec2[4](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1));
void main(){vec2 p=P[gl_VertexID]*vec2(170.,170.);vW=vec3(p.x,0.,p.y-50.);gl_Position=uM*vec4(vW,1.);}`;
const FG=COMMON+`in vec3 vW;out vec4 o;
void main(){vec2 g=vW.xz/2.35,w=fwidth(g),d=abs(fract(g-.5)-.5);vec2 l=1.-smoothstep(w*.4,w*1.6,d);float line=max(l.x,l.y)*(1.-smoothstep(.15,.6,max(w.x,w.y)));
float pulse=smoothstep(2.5,0.,abs(length(vW.xz)-mod(uT*7.,95.)));
float lum=.035+line*(.2+.4*pulse)+lamp(vW)*(.12+line*.5);float f=fog(vW);o=vec4(mix(mix(vec3(.45,.55,1.),vec3(.95,.35,.85),smoothstep(10.,45.,length(vW.xz)))*lum,haze(vec3(0.))*mix(.62,1.,uAlley),f),mix(.42,1.,f));}`;
const VR=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec2 aU;uniform mat4 uM;uniform float uFlip;out vec3 vW;out vec2 vU;
void main(){vW=aP;vU=aU;gl_Position=uM*vec4(aP.x,aP.y*uFlip,aP.z,1.);}`;
const FR=COMMON+`in vec3 vW;in vec2 vU;uniform float uFlow,uFlip,uDimR,uLen,uShow;out vec4 o;
void main(){
  if(vU.y>uLen*uShow)discard;
  float x=vU.x,w=fwidth(x)*1.2;vec3 pink=vec3(1.,.2,.72),cyan=vec3(.22,.86,1.);
  vec3 c=vec3(.13,.11,.2)*(1.+.7*pow(max(0.,1.-abs(x+.25+.25*sin(vU.y*.16))),3.));           // 금속 같은 바닥
  float ed=smoothstep(.8-w,.86,abs(x));c=mix(c,pink*(.72+.28*sin(vU.y*.5-uFlow*5.)),ed);
  for(int i=0;i<9;i++){float fi=float(i),h=hash(vec2(fi,4.)),lane=-.7+fi*.175,dir=x<0.?-1.:1.;
    float L=9.+h*13.,q=fract((vU.y*dir-uFlow*(8.+h*13.))/L+h*7.);float tail=pow(q,3.5)*step(q,.985);  // 앞은 밝고 뒤로 길게 끌리는 빛줄기
    float line=1.-smoothstep(.03,.03+.03+w,abs(x-lane));c+=mix(pink,cyan,step(.55,hash(vec2(fi,8.))))*tail*line*1.15;}
  c+=pink*.1*lamp(vW);c=mix(c*uDimR,haze(vW),fog(vW)*.7);if(uFlip<0.)c*=.75;
  o=vec4(min(c,1.),1.);}`;
const VQ=`#version 300 es
out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,1.,1.);}`;
const FK=`#version 300 es
precision highp float;in vec2 v;uniform float uHz,uAlley,uA;out vec4 o;
void main(){float y=v.y-uHz;float below=step(y,0.),dn=-y;y=max(y,0.);vec3 c=vec3(.04,.05,.2)+vec3(.38,.05,.3)*exp(-y*6.)+vec3(.46,.17,.0)*exp(-y*18.);c=mix(c,mix(vec3(.2,.08,.26),vec3(.05,.04,.12),smoothstep(0.,.16,dn)),below);      // 노을이 남은 지평선
vec2 g=floor(v*vec2(300.,190.));float q=fract(sin(dot(g,vec2(12.99,78.23)))*43758.5);c+=step(.9975,q)*step(.12,y)*.6*(1.-uAlley);
vec2 q2=vec2((v.x-.5)*uA,v.y-uHz);float gl=exp(-pow(abs(q2.x)*3.4,1.6));vec3 al=mix(vec3(.42,.6,1.),vec3(.95,.3,.85),smoothstep(.0,.55,q2.y))*(.18+.62*gl*exp(-max(q2.y,0.)*1.1));c=mix(c,al,uAlley);o=vec4(c,1.);}`;
const FP=`#version 300 es
precision highp float;in vec2 v;uniform sampler2D uS;uniform float uH,uWarp,uDot;uniform vec2 uCen;out vec4 o;
const float B[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
vec3 pal(int L,vec3 u){return L==0?vec3(9,20,26):L==1?vec3(10,20,28)+u*46.:L==2?vec3(6,12,16)+u*142.:L==3?u*255.:mix(u*255.,vec3(255),.68);}
void main(){vec4 s=texture(uS,v);if(uWarp>.02){vec2 d=(uCen-v)*uWarp*.2;vec4 a=s;float n=1.;for(int i=1;i<10;i++){float k=float(i)/9.;vec4 q=texture(uS,v+d*k);a=max(a*.93,q*(1.-k*.35));}s=mix(s,a,min(1.,uWarp*1.4)*smoothstep(.05,.45,length(uCen-v)));}ivec2 p=ivec2(gl_FragCoord.xy/uDot);float mx=max(s.r,max(s.g,s.b));vec3 u=s.rgb/max(mx,.004);float t=clamp(mx,0.,1.)*10.;float b=floor(t);if(t-b>(B[((int(uH/uDot)-1-p.y)&3)*4+(p.x&3)]+.5)/16.)b+=1.;
b=min(b,10.)*.4;int L=int(b);vec3 c=mix(pal(L,u),pal(min(L+1,4),u),fract(b));o=vec4(c/255.,1.);}`;

let gl=null,G=null;const G_CYL=[0,0];
function initGL(){
  gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'low-power'});if(!gl){G=null;return}
  const prog=(vs,fs)=>{const p=gl.createProgram();[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]].forEach(([k,s])=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);
      if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)});gl.linkProgram(p);
    const u={};return{p,u:n=>n in u?u[n]:u[n]=gl.getUniformLocation(p,n)}};
  const V=[];[[0,1,2],[1,2,0],[2,0,1]].forEach(([a,b,c])=>[-1,1].forEach(s=>[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]].forEach(([p,q])=>{
    const P=[0,0,0],N=[0,0,0];P[a]=s*.5;P[b]=p*.5;P[c]=q*.5;P[1]+=.5;N[a]=s;V.push(...P,...N)})));
  const N=28;G_CYL[0]=V.length/6;const push=(a,y,k,n)=>V.push(Math.sin(a)*k*.5,y,Math.cos(a)*k*.5,...n);
  for(let i=0;i<N;i++){const a=i/N*Math.PI*2,b=(i+1)/N*Math.PI*2,na=[Math.sin(a),0,Math.cos(a)],nb=[Math.sin(b),0,Math.cos(b)],U=[0,1,0];
    push(a,0,1,na);push(b,0,1,nb);push(b,1,1,nb);push(a,0,1,na);push(b,1,1,nb);push(a,1,1,na);push(a,1,1,U);push(b,1,1,U);push(0,1,0,U)}
  G_CYL[1]=V.length/6-G_CYL[0];
  G={box:prog(VS,FS),ground:prog(VG,FG),sky:prog(VQ,FK),post:prog(VQ,FP),road:prog(VR,FR),rvao:gl.createVertexArray(),rbuf:gl.createBuffer(),empty:gl.createVertexArray(),vao:gl.createVertexArray(),inst:gl.createBuffer(),moving:gl.createBuffer(),set:gl.createBuffer(),setMoving:gl.createBuffer(),fbo:gl.createFramebuffer(),tex:gl.createTexture(),dep:gl.createRenderbuffer()};
  gl.bindVertexArray(G.vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(V),gl.STATIC_DRAW);
  [0,1].forEach(i=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)});
  gl.bindBuffer(gl.ARRAY_BUFFER,G.inst);[[2,3,0],[3,3,12],[4,4,24]].forEach(([i,n,o])=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,o);gl.vertexAttribDivisor(i,1)});
}
function offsetInstances(k,buf){gl.bindVertexArray(G.vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);[[2,3,0],[3,3,12],[4,4,24]].forEach(([i,n,o])=>gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,k*40+o))}
function upload(){
  if(!G)return;const st=[...boxes,...cyls].flat(),nd=dyn.length+beams.length;dynBuf=new Float32Array(nd*10);turns=new Float32Array(CATS.flatMap(c=>[c.cx,c.cz,Math.cos(c.r),Math.sin(c.r)]));
  gl.bindVertexArray(G.rvao);gl.bindBuffer(gl.ARRAY_BUFFER,G.rbuf);gl.bufferData(gl.ARRAY_BUFFER,road.data,gl.STATIC_DRAW);[[0,3,0],[1,2,12]].forEach(([i,n,o])=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,20,o)});gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER,G.inst);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(st),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,G.set);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(set.flat()),gl.STATIC_DRAW);
}
function sizeGL(){
  cv.width=w;cv.height=h;if(!G)return;
  gl.bindTexture(gl.TEXTURE_2D,G.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,Math.round(w*SS),Math.round(h*SS),0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]].forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
  gl.bindRenderbuffer(gl.RENDERBUFFER,G.dep);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,Math.round(w*SS),Math.round(h*SS));
  gl.bindFramebuffer(gl.FRAMEBUFFER,G.fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,G.tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,G.dep);
}
let dynBuf=null,turns=null;
const HUES=new Float32Array(CATS.flatMap(c=>c.hue.map(v=>v/255)));
function draw(t){
  const alley=ride<1?1-smooth(.34,.6,ride):0,fogD=mix(basis.dist,7,alley);
  const M=viewProj(),e=basis.e;
  // 마우스 위치에 떠 있는 등불: 광선을 도시 한가운데 깊이까지 쏴서 3D 위치를 정한다
  const d=ray(mouse.x,mouse.y),L=e.map((v,i)=>v+d[i]*(ride<1?14:basis.dist*.92));L[1]=Math.max(.6,L[1]);
  const use=p=>{gl.useProgram(p.p);gl.uniformMatrix4fv(p.u('uM'),false,M);gl.uniform3fv(p.u('uEye'),e);gl.uniform3fv(p.u('uLamp'),L);gl.uniform1f(p.u('uT'),t);gl.uniform3fv(p.u('uC[0]'),HUES);gl.uniform1f(p.u('uDist'),fogD);gl.uniform1f(p.u('uAlley'),alley);gl.uniform1f(p.u('uLampOn'),mouse.in&&!reduce?1:0)};
  dyn.forEach((f,i)=>dynBuf.set(f(t),i*10));beams.forEach((f,i)=>dynBuf.set(f(t),(dyn.length+i)*10));
  const inAlley=ride<.66,inCity=ride>.3;
  if(inAlley){gl.bindBuffer(gl.ARRAY_BUFFER,G.setMoving);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(setDyn.flatMap(f=>f(t))),gl.STREAM_DRAW)}
  const nb=boxes.length,nc=cyls.length,nd=dyn.length;
  gl.bindBuffer(gl.ARRAY_BUFFER,G.moving);gl.bufferData(gl.ARRAY_BUFFER,dynBuf,gl.STREAM_DRAW);      // 통째로 새로 올려야 GPU가 이전 프레임을 기다리지 않는다
  gl.bindFramebuffer(gl.FRAMEBUFFER,G.fbo);gl.viewport(0,0,Math.round(w*SS),Math.round(h*SS));gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.bindVertexArray(G.empty);gl.useProgram(G.sky.p);const pitch=Math.asin(clamp(-basis.f[1],-1,1));gl.uniform1f(G.sky.u('uAlley'),alley);gl.uniform1f(G.sky.u('uA'),basis.a);gl.uniform1f(G.sky.u('uHz'),(Math.tan(pitch)/tanV+basis.sy+1)/2);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
  const some=(buf,from,cnt,first=0,verts=36)=>{offsetInstances(from,buf);gl.drawArraysInstanced(gl.TRIANGLES,first,verts,cnt)};
  const setup=flip=>{use(G.box);gl.uniform4fv(G.box.u('uR[0]'),turns);gl.uniform1f(G.box.u('uFlip'),flip);gl.uniform1f(G.box.u('uRise'),rise);gl.uniform1f(G.box.u('uHover'),hover?hover.idx:-9);gl.uniform1f(G.box.u('uSel'),sel?sel.idx:-9)};
  const city3=flip=>{setup(flip);if(inAlley){gl.uniform1f(G.box.u('uRise'),9);some(G.set,0,set.length);some(G.setMoving,0,setDyn.length);gl.uniform1f(G.box.u('uRise'),rise)}if(!inCity)return;some(G.inst,0,nb);some(G.inst,nb,nc,...G_CYL);some(G.moving,0,nd);
    use(G.road);[['uFlip',flip],['uFlow',flow],['uDimR',sel?.6:1],['uLen',road.len],['uShow',reduce?1:ease(rise*1.15)]].forEach(([k,v])=>gl.uniform1f(G.road.u(k),v));gl.bindVertexArray(G.rvao);gl.drawArrays(gl.TRIANGLE_STRIP,0,road.n)};
  city3(-1);                                                    // 젖은 바닥에 비친 도시
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);use(G.ground);gl.bindVertexArray(G.empty);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disable(gl.BLEND);
  city3(1);
if(beams.length&&inCity){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);setup(1);some(G.moving,nd,beams.length);gl.depthMask(true);gl.disable(gl.BLEND)}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.disable(gl.DEPTH_TEST);gl.useProgram(G.post.p);gl.uniform1f(G.post.u('uH'),h);gl.uniform1f(G.post.u('uDot'),PX<1?2:1);gl.uniform1f(G.post.u('uWarp'),warp);gl.uniform2f(G.post.u('uCen'),(basis.sx+1)/2,(basis.sy*(sel||ride<1?1:.2)+1)/2);gl.bindTexture(gl.TEXTURE_2D,G.tex);gl.bindVertexArray(G.empty);gl.drawArrays(gl.TRIANGLES,0,3);
}
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();G=null});
cv.addEventListener('webglcontextrestored',()=>{initGL();upload();sizeGL()});

/* ---------- loop: 화면에 보일 때만 돈다 ---------- */
const copy=city.querySelector('.hero-copy');
let raf=0,last=0,slow=16,waited=0,clock=0,visible=true;
function frame(now){
  raf=requestAnimationFrame(frame);if((SS>1||PX<2)&&ride===1&&last){slow=mix(slow,Math.min(200,now-last),.04);if(slow>40){slow=16;if(SS>1)SS=1;else{PX*=2;w=Math.ceil(W/PX);h=Math.ceil(H/PX);cv.width=w;cv.height=h}sizeGL()}}   // 느린 기기에서는 안티앨리어싱을 끄고, 그래도 느리면 도트를 키운다
  const gap=Math.max(0,(now-last)/1000||0),dt=Math.min(.05,gap);last=now;if(!reduce)clock+=dt;
  if(!ride&&!flying&&(waited+=Math.min(.25,gap))>=3)enter();      // 누르지 않아도 3초 뒤에 들어간다 (화면에 보이는 동안만 센다)
  if(rise<1&&ride>.36)rise=Math.min(1,rise+dt/(land||!flying?1.8:3.2/SPEED));
  stepCamera(clock,dt);if(copy&&!reduce)copy.style.transform=`translate3d(${(cam.mx*-26).toFixed(1)}px,${(cam.my*-14+lift*-60).toFixed(1)}px,0)`;if(G)draw(clock);place();
}
function run(){const on=visible&&!document.hidden;if(on&&!raf){last=performance.now();raf=requestAnimationFrame(frame)}else if(!on&&raf){cancelAnimationFrame(raf);raf=0}}
new IntersectionObserver(([e])=>{visible=e.isIntersecting;run()}).observe(city);
document.addEventListener('visibilitychange',run);

// 이름표가 피해야 할 글자들(이름, 소개, 링크, 메뉴, 안내)의 자리. 도시 왼쪽 위를 0으로 잰다
let still=[];
function measure(){CATS.forEach(c=>{c.sw=c.sign.offsetWidth;c.sh=c.sign.offsetHeight});ALERTS.forEach(a=>{if(a.el){a.ew=a.el.offsetWidth;a.eh=a.el.offsetHeight}});
  const o=city.getBoundingClientRect(),add=(q,m)=>q.width&&still.push([q.left-o.left-m,q.top-o.top-m,q.right-o.left+m,q.bottom-o.top+m]);still=[];
  city.querySelectorAll('.hero-copy h1,.hero-copy p').forEach(el=>{const g=document.createRange();g.selectNodeContents(el);[...g.getClientRects()].forEach(q=>add(q,3))});
  const n=document.querySelector('.pill,.nav'),h=document.getElementById('hint');if(n){const q=n.getBoundingClientRect(),y=getComputedStyle(n).position==='fixed'?0:o.top;still.push([q.left-o.left-4,q.top-y-4,q.right-o.left+4,q.bottom-y+4])}if(h)add(h.getBoundingClientRect(),3)}
// 겹치지 않는 가장 가까운 자리를 찾는다. 지금 자리가 괜찮으면 그대로 둬서 떨리지 않는다
const TRY=[];for(const dy of[0,12,24,36,48,60,76,92,110,-12,-24,-36,-50,-66])for(const dx of[0,18,-18,36,-36,56,-56,80,-80,108,-108,140,-140])TRY.push([dx,dy,Math.abs(dx)+Math.abs(dy)*(dy<0?1.1:.8)]);TRY.sort((a,b)=>a[2]-b[2]);
function settle(o,box,taken){
  const free=t=>{const q=[box[0]+t[0],box[1]+t[1],box[2]+t[0],box[3]+t[1]];return q[0]>=2&&q[2]<=W-2&&!taken.some(b=>q[0]<b[2]&&q[2]>b[0]&&q[1]<b[3]&&q[3]>b[1])};
  let to=TRY[0];
  if(!sel){const best=TRY.find(free)||TRY[0];to=o.spot&&free(o.spot)&&o.spot[2]<best[2]+22?o.spot:best}
  o.spot=to;const k=o.off&&!reduce?.16:1;o.off=o.off||[0,0];o.off=[mix(o.off[0],to[0],k),mix(o.off[1],to[1],k)];
  if(!sel)taken.push([box[0]+to[0],box[1]+to[1],box[2]+to[0],box[3]+to[1]]);return o.off;
}
function resize(){
  measure();
  W=city.clientWidth;H=city.clientHeight;w=Math.ceil(W/PX);h=Math.ceil(H/PX);
  if(mobile!==small()){layout();upload()}
  sizeGL();camT=sel?focus(sel):home();if(!cam)cam={...camT};
}

/* ---------- html overlays ---------- */
CATS.forEach(c=>{const s=document.createElement('button');s.className='sign';s.type='button';s.dataset.id=c.id;s.innerHTML=`<span>~/${c.slug}</span><b>${c.name}</b><em>${c.posts.length}</em>`;
  s.addEventListener('click',e=>{e.stopPropagation();if(!dragged)open(c)});s.addEventListener('mouseenter',()=>hover=c);s.addEventListener('mouseleave',()=>hover=null);
  s.addEventListener('focus',()=>{if(s.matches(':focus-visible'))hover=c});s.addEventListener('blur',()=>hover=null);signsEl.appendChild(s);s.style.setProperty('--c',`rgb(${c.hue})`);c.sign=s});
ALERTS.forEach(a=>{if(!CATS.find(k=>k.id===a.cat)?.posts.length)return;const el=document.createElement('button');el.type='button';el.className='alert';el.innerHTML=`<i></i>${a.label}`;
  el.addEventListener('click',e=>{e.stopPropagation();if(!dragged)open(CATS.find(k=>k.id===a.cat))});alertsEl.appendChild(el);a.el=el});
function place(){
  const show=Math.min(clamp((rise-.6)/.35,0,1),clamp((ride-.82)/.18,0,1));
  signsEl.style.opacity=alertsEl.style.opacity=show;signsEl.style.visibility=alertsEl.style.visibility=show>.05?'':'hidden';
  if(copy)copy.style.setProperty('--ride',ride===0?1:Math.max(1-ride*7,clamp((ride-.84)/.16,0,1)));city.classList.toggle('flying',ride>0&&ride<.9);
  const taken=still.slice(),tags=[];
  CATS.forEach(c=>{const p=project(c.cx,c.tip*riseOf(c)+.25,c.cz),k=clamp(basis.dist/p[2],.82,1.18);tags.push([c,p,k])});   // 가까운 간판일수록 크게
  tags.sort((a,b)=>a[1][2]-b[1][2]).forEach(([c,p,k])=>{   // 가까운 건물 이름표부터 자리를 잡는다
    const half=c.sw*k/2,sx=sel?p[0]:clamp(p[0],half+6,W-half-6),[ox,oy]=settle(c,[sx-half+3,p[1]-c.sh*k+3,sx+half+(mobile?-3:9),p[1]-12],taken);
    c.sign.style.transform=`translate(${sx+ox}px,${p[1]+oy}px) translate(-50%,-100%) scale(${k.toFixed(3)})`;c.sign.style.zIndex=Math.round(1000-p[2]*5);
    c.sign.classList.toggle('hot',hover===c||sel===c);c.sign.classList.toggle('dim',!!sel&&sel!==c)});
  ALERTS.forEach(a=>{if(!a.el)return;const p=project(a.p[0],a.p[1]*riseOf(a.c),a.p[2]),ew=a.ew;let ax=p[0]+12;if(ax+ew>W-8)ax=p[0]-ew-12;
    const [ox,oy]=settle(a,[ax-2,p[1]-a.eh/2-2,ax+ew+2,p[1]+a.eh/2+2],taken);
    a.el.style.transform=`translate(${ax+ox}px,${p[1]+oy}px) translateY(-50%)`;a.el.classList.toggle('dim',!!sel&&sel.id!==a.cat)});
}

/* ---------- interaction ---------- */
const at=e=>{const r=city.getBoundingClientRect();return[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]};
const enterBtn=document.getElementById('enter');
if(!ride)city.classList.add('alley');else enterBtn.hidden=true;
function enter(){if(ride||flying)return;flying=true;warpT=9;city.classList.remove('alley');enterBtn.hidden=true;try{sessionStorage.setItem('city-in','1')}catch{}}
enterBtn.addEventListener('click',e=>{e.stopPropagation();enter()});
const UI='.panel,.pill,.info-hub,.hero-copy a';
city.addEventListener('pointerdown',e=>{dragged=false;if(e.button||ride<1||e.target.closest(UI))return;drag={x:e.clientX,s:spinT}});
city.addEventListener('pointermove',e=>{[mouse.x,mouse.y]=at(e);mouse.in=e.pointerType==='mouse';
  if(drag){const dx=e.clientX-drag.x;if(Math.abs(dx)>6)dragged=true;if(dragged){spinT=clamp(drag.s-dx/W*1.5,-.75,.75);hover=null;city.style.cursor='grabbing';return}}
  if(e.target.closest(UI)||ride<1){hover=null;city.style.cursor=ride?'':'pointer';return}
  hover=e.target.closest('.sign')?CATS.find(c=>c.sign===e.target.closest('.sign')):pick(mouse.x,mouse.y);city.style.cursor=hover?'pointer':'grab'});
const endDrag=()=>{drag=null;city.style.cursor='';setTimeout(()=>dragged=false)};   // 끌기 직후의 클릭만 무시한다
addEventListener('pointerup',endDrag);addEventListener('pointercancel',endDrag);
city.addEventListener('pointerleave',()=>{mouse.in=false;hover=null});
city.addEventListener('click',e=>{if(dragged||e.target.closest(UI+',.sign,.alert'))return;if(ride<1){if(flying)skip=true;else enter();return}const c=pick(...at(e));if(c)open(c);else if(sel)close()});
if(!reduce)addEventListener('scroll',()=>{lift=clamp(scrollY/(H||1),0,1)},{passive:true});   // 아래로 내리면 도시를 위에서 내려다본다

const pTitle=document.getElementById('pTitle'),pPath=document.getElementById('pPath'),pDesc=document.getElementById('pDesc'),pList=document.getElementById('pList'),pMore=document.getElementById('pMore');
const GLYPHS='!<>-_\\/[]{}=+*^?#01';
function scramble(el,text){if(reduce){el.textContent=text;return}let f=0;const tot=18;clearInterval(el._t);
  el._t=setInterval(()=>{f++;el.textContent=[...text].map((ch,i)=>i<text.length*f/tot||ch===' '?ch:GLYPHS[Math.random()*GLYPHS.length|0]).join('');if(f>=tot){clearInterval(el._t);el.textContent=text}},34)}
function open(c){if(sel!==c)warpT=0;if(ride<1){ride=1;rise=Math.max(rise,.5);city.classList.remove('alley');enterBtn.hidden=true}sel=c;hover=null;panel.style.setProperty('--c',`rgb(${c.hue})`);spinT=0;camT=focus(c);
  pPath.textContent=`~/city/${c.slug}  ${c.posts.length} posts`;scramble(pTitle,c.name);pDesc.textContent=c.desc;
  pList.innerHTML=c.posts.length?c.posts.slice(0,6).map((p,i)=>`<li style="--i:${i}"><a href="p/${encodeURIComponent(p.id)}/"><time>${p.date}</time><b>${p.title}</b><span>${p.sum}</span></a></li>`).join(''):`<li class="empty" style="--i:0">아직 글 없음</li>`;
  pMore.hidden=!c.posts.length;pMore.textContent=c.posts.length>6?`이 구역 글 ${c.posts.length}편 모두 보기`:'이 구역 글만 아래에서 보기';pMore.onclick=e=>{e.preventDefault();close();window.filterFeed&&filterFeed(c.id)};
  panel.classList.add('on');panel.setAttribute('aria-hidden','false');city.classList.add('zoomed');
  setTimeout(()=>document.getElementById('pClose').focus({preventScroll:true}),50)}
function close(){const last=sel;sel=null;warpT=0;spinT=0;camT=home();panel.classList.remove('on');panel.setAttribute('aria-hidden','true');city.classList.remove('zoomed');last&&last.sign.focus({preventScroll:true})}
document.getElementById('pClose').addEventListener('click',close);
addEventListener('keydown',e=>{if(e.key==='Escape'&&sel)close()});
document.querySelectorAll('[data-open]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();city.scrollIntoView();open(CATS.find(c=>c.id===a.dataset.open))}));

let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(resize,120)});
try{initGL()}catch(err){console.warn('3D 도시를 그리지 못했어요',err);G=null}
resize();run();document.fonts?.ready.then(measure);
if(copy&&window.ResizeObserver)new ResizeObserver(measure).observe(copy);     // 방문자 수가 늦게 나타나도 자리를 다시 잰다
})();
