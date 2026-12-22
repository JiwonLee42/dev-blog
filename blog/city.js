/* Dithered cyber city. Each front building = a category. */
(()=>{
const city=document.getElementById('city'),cv=document.getElementById('cv'),cx=cv.getContext('2d');
const oc=document.createElement('canvas'),ox=oc.getContext('2d',{willReadFrequently:true});
const signsEl=document.getElementById('signs'),alertsEl=document.getElementById('alerts');
const panel=document.getElementById('panel');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

const PAL=[[11,26,29],[20,58,51],[47,143,92],[94,255,136],[212,255,224]];
const RED=[255,77,61];
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v+.5)/16);

let S,W,H,w,h,far,mid,img;
let mouse={x:.5,y:.4,in:false},par=0;
let cam={x:0,y:0,z:1},camT={x:0,y:0,z:1};
let hover=null,sel=null;

function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const g=v=>{v=Math.max(0,Math.min(255,v|0));return`rgb(${v},${v},${v})`};

/* ---------- geometry ---------- */
function build(){
  S=innerWidth<760?2:3;W=city.clientWidth;H=city.clientHeight;w=Math.ceil(W/S);h=Math.ceil(H/S);
  cv.width=oc.width=w;cv.height=oc.height=h;img=cx.createImageData(w,h);
  cam={x:w/2,y:h/2,z:1};camT={...cam};
  const R=rng(7);
  CATS.forEach(c=>{
    c.w=Math.max(12,Math.round(c.bw*w));c.h=Math.round(c.bh*h*.8);c.x0=Math.round(c.x*w);c.y0=h-c.h;
    if(innerWidth<760){c.w=Math.max(10,Math.round(c.bw*w*1.15));c.x0=Math.round((c.x*1.12-.02)*w);c.h=Math.round(c.bh*h*.68);c.y0=h-c.h}
    c.phase=R()*Math.PI*2;c.win=[];const cols=Math.floor((c.w-3)/3),rows=Math.floor((c.h-8)/4);
    for(let r=0;r<rows;r++)for(let k=0;k<cols;k++)c.win.push({x:2+k*3,y:6+r*4,on:R()<.32,f:R()<.04,ph:R()*9});
  });
  far=layer(w*1.3,26,.38,3,.08,R);mid=layer(w*1.3,18,.5,9,.22,R);
}
function layer(lw,n,maxH,lum,winP,R){
  const c=document.createElement('canvas');c.width=lw;c.height=h;const x=c.getContext('2d');
  for(let i=0;i<n;i++){const bw=6+R()*lw/n*1.1,bh=h*(.12+R()*maxH),bx=R()*lw,by=h-bh;
    x.fillStyle=g(lum*4+R()*10);x.fillRect(bx,by,bw,bh);
    if(R()<.4){x.fillRect(bx+bw/2,by-6-R()*10,1,8)}
    for(let yy=by+4;yy<h;yy+=4)for(let xx=bx+2;xx<bx+bw-2;xx+=3)if(R()<winP){x.fillStyle=g(40+lum*7+R()*40);x.fillRect(xx,yy,2,2)}}
  return c;
}

/* ---------- drawing ---------- */
function drawTop(c,x,y,lum,t){
  ox.fillStyle=g(lum);
  const m=x+c.w/2;
  if(c.top==='mast'){ox.fillRect(m-3,y-4,6,4);ox.fillRect(m,y-22,1,18);ox.fillStyle=g(Math.sin(t/300+c.x0)>0?255:60);ox.fillRect(m-1,y-24,3,3)}
  if(c.top==='step'){ox.fillRect(x+4,y-10,c.w-8,10);ox.fillRect(x+10,y-18,c.w-20,8);}
  if(c.top==='spire'){for(let i=0;i<14;i++)ox.fillRect(m-(14-i)/4,y-i*2-2,(14-i)/2,2);ox.fillRect(m,y-40,1,12)}
  if(c.top==='dish'){ox.fillRect(x+3,y-5,8,5);ox.beginPath();ox.arc(x+c.w-8,y-6,6,Math.PI,0);ox.fill()}
  if(c.top==='flat'){ox.fillRect(x+3,y-4,c.w*.3,4);ox.fillRect(x+c.w*.6,y-6,4,6)}
}
function frame(t){
  cam.x+=(camT.x-cam.x)*.08;cam.y+=(camT.y-cam.y)*.08;cam.z+=(camT.z-cam.z)*.08;
  par+=(((mouse.x-.5)*-10)-par)*.06;
  ox.setTransform(1,0,0,1,0,0);
  const sky=ox.createLinearGradient(0,0,0,h);sky.addColorStop(0,g(4));sky.addColorStop(.7,g(26));sky.addColorStop(1,g(40));
  ox.fillStyle=sky;ox.fillRect(0,0,w,h);
  ox.setTransform(cam.z,0,0,cam.z,w/2-cam.x*cam.z,h/2-cam.y*cam.z);
  const dimAll=sel?.55:1;
  ox.globalAlpha=dimAll;ox.drawImage(far,-w*.15+par*.4,-h*.02);ox.drawImage(mid,-w*.15+par*.8,0);ox.globalAlpha=1;
  const fx=par*1.4;
  CATS.forEach(c=>{
    const bob=reduce?0:Math.sin(t/1200+c.phase)*1.4,x=c.x0+fx,y=c.y0+bob,isS=sel===c,isH=hover===c,d=sel&&!isS?.5:1;
    const body=(isS?62:isH?52:40)*d;
    ox.fillStyle=g(body);ox.fillRect(x,y,c.w,c.h);drawTop(c,x,y,body,t);
    // edge highlight
    ox.fillStyle=g(body+28);ox.fillRect(x,y,1,c.h);
    for(const wn of c.win){
      let on=wn.on||isS||(isH&&(wn.ph%3)<1.6);
      if(wn.f&&!reduce)on=Math.sin(t/180+wn.ph*7)>.3?!on:on;
      ox.fillStyle=g((on?(isS?245:isH?215:150+wn.ph*8):58)*d);ox.fillRect(x+wn.x,y+wn.y,2,2);
    }
    // A slow diagnostic sweep makes each building feel active without turning the city into noise.
    if(!reduce){const sweep=((t/34+c.phase*80)%(c.h+18))-9;ox.fillStyle=`rgba(94,255,136,${isS?.22:isH?.14:.06})`;ox.fillRect(x,y+sweep,c.w,1)}
  });
  // street glow
  ox.setTransform(1,0,0,1,0,0);
  ox.globalCompositeOperation='lighter';
  const mx=mouse.x*w,my=mouse.y*h,rad=h*.55;
  const lg=ox.createRadialGradient(mx,my,0,mx,my,rad);lg.addColorStop(0,`rgba(255,255,255,${mouse.in?.2:.1})`);lg.addColorStop(1,'rgba(255,255,255,0)');
  ox.fillStyle=lg;ox.fillRect(0,0,w,h);
  if(!reduce){const sy=(t/22)%(h*1.6)-h*.3;const sg=ox.createLinearGradient(0,sy-14,0,sy+14);sg.addColorStop(0,'rgba(255,255,255,0)');sg.addColorStop(.5,'rgba(255,255,255,.09)');sg.addColorStop(1,'rgba(255,255,255,0)');ox.fillStyle=sg;ox.fillRect(0,sy-14,w,28)}
  const fog=ox.createLinearGradient(0,h*.8,0,h);fog.addColorStop(0,'rgba(255,255,255,0)');fog.addColorStop(1,'rgba(255,255,255,.08)');ox.fillStyle=fog;ox.fillRect(0,h*.8,w,h*.2);
  ox.globalCompositeOperation='source-over';

  // dither
  const src=ox.getImageData(0,0,w,h).data,o=img.data;
  for(let y=0;y<h;y++){const by=(y&3)<<2;for(let x=0;x<w;x++){const i=(y*w+x)<<2;const v=src[i]/255*4;let b=v|0;if(v-b>BAYER[by|(x&3)])b++;if(b>4)b=4;const p=PAL[b];o[i]=p[0];o[i+1]=p[1];o[i+2]=p[2];o[i+3]=255}}
  // red incident windows
  ALERTS.forEach(a=>{const c=CATS.find(k=>k.id===a.cat);const p=toScreen(c.x0+fx+c.w*a.fx,c.y0+c.h*a.fy);a.sx=p[0];a.sy=p[1];
    if(Math.sin(t/240+a.fx*9)>-.4||reduce){const s=Math.max(2,Math.round(3*cam.z));for(let yy=0;yy<s;yy++)for(let xx=0;xx<s+1;xx++){const X=Math.round(p[0])+xx,Y=Math.round(p[1])+yy;if(X<0||Y<0||X>=w||Y>=h)continue;const i=(Y*w+X)<<2;o[i]=RED[0];o[i+1]=RED[1];o[i+2]=RED[2]}}});
  cx.putImageData(img,0,0);
  place(fx);
  requestAnimationFrame(frame);
}
const toScreen=(x,y)=>[(x-cam.x)*cam.z+w/2,(y-cam.y)*cam.z+h/2];
const toWorld=(x,y)=>[(x-w/2)/cam.z+cam.x,(y-h/2)/cam.z+cam.y];

/* ---------- html overlays ---------- */
CATS.forEach(c=>{const s=document.createElement('button');s.className='sign';s.type='button';s.dataset.id=c.id;s.innerHTML=`<span>~/${c.slug}</span><b>${c.name}</b><em>${c.posts.length}</em>`;
  s.addEventListener('click',e=>{e.stopPropagation();open(c)});s.addEventListener('mouseenter',()=>hover=c);s.addEventListener('mouseleave',()=>hover=null);signsEl.appendChild(s);c.sign=s});
ALERTS.forEach(a=>{if(!CATS.find(k=>k.id===a.cat)?.posts.length)return;const el=document.createElement('button');el.type='button';el.className='alert';el.innerHTML=`<i></i>${a.label}`;
  el.addEventListener('click',e=>{e.stopPropagation();open(CATS.find(k=>k.id===a.cat))});alertsEl.appendChild(el);a.el=el});
function place(fx){
  CATS.forEach(c=>{if(!c.sign)return;const tops={mast:26,spire:42,step:20,dish:12,flat:8}[c.top];const p=toScreen(c.x0+fx+c.w/2,c.y0-tops);
    const half=c.sign.offsetWidth/2,sx=Math.min(Math.max(p[0]*S,half+6),W-half-6);c.sign.style.transform=`translate(${sx}px,${p[1]*S}px) translate(-50%,-100%)`;
    c.sign.classList.toggle('hot',hover===c||sel===c);c.sign.classList.toggle('dim',!!sel&&sel!==c)});
  ALERTS.forEach(a=>{if(!a.el)return;const ew=a.el.offsetWidth;let ax=a.sx*S+12;if(ax+ew>W-8)ax=a.sx*S-ew-8;a.el.style.transform=`translate(${ax}px,${a.sy*S-6}px)`;a.el.classList.toggle('dim',!!sel&&sel.id!==a.cat)});
}

/* ---------- interaction ---------- */
function hit(e){const r=city.getBoundingClientRect();const sx=(e.clientX-r.left)/S,sy=(e.clientY-r.top)/S;const[wx,wy]=toWorld(sx,sy);const fx=par*1.4;
  return CATS.find(c=>wx>=c.x0+fx-2&&wx<=c.x0+fx+c.w+2&&wy>=c.y0-30&&wy<=h)||null}
city.addEventListener('pointermove',e=>{const r=city.getBoundingClientRect();mouse.x=(e.clientX-r.left)/r.width;mouse.y=(e.clientY-r.top)/r.height;mouse.in=true;
  if(e.target.closest('.panel'))return;hover=hit(e);city.style.cursor=hover?'pointer':'default'});
city.addEventListener('pointerleave',()=>{mouse.in=false;hover=null});
city.addEventListener('click',e=>{if(e.target.closest('.panel,.pill,.sign,.alert,.hero-copy a'))return;const c=hit(e);if(c)open(c);else if(sel)close()});

const pTitle=document.getElementById('pTitle'),pPath=document.getElementById('pPath'),pDesc=document.getElementById('pDesc'),pList=document.getElementById('pList'),pMore=document.getElementById('pMore');
const GLYPHS='!<>-_\\/[]{}=+*^?#01';
function scramble(el,text){if(reduce){el.textContent=text;return}let f=0;const tot=18;clearInterval(el._t);
  el._t=setInterval(()=>{f++;el.textContent=[...text].map((ch,i)=>i<text.length*f/tot||ch===' '?ch:GLYPHS[Math.random()*GLYPHS.length|0]).join('');if(f>=tot){clearInterval(el._t);el.textContent=text}},34)}
function open(c){sel=c;
  const z=innerWidth<760?1.25:1.45;const shift=innerWidth<760?0:(w*.2)/z;
  camT={x:c.x0+par*1.4+c.w/2+shift,y:innerWidth<760?c.y0+h*.3:Math.min(h/2,c.y0+c.h*.35+h*.08),z};
  pPath.textContent=`~/city/${c.slug}  ${c.posts.length} posts`;scramble(pTitle,c.name);pDesc.textContent=c.desc;
  pList.innerHTML=c.posts.length?c.posts.slice(0,6).map((p,i)=>`<li style="--i:${i}"><a href="p/${encodeURIComponent(p.id)}/"><time>${p.date}</time><b>${p.title}</b><span>${p.sum}</span></a></li>`).join(''):`<li class="empty" style="--i:0">아직 글이 없어요. 곧 올라와요.</li>`;
  pMore.hidden=!c.posts.length;pMore.textContent=c.posts.length>6?`이 구역 글 ${c.posts.length}편 모두 보기`:'이 구역 글만 아래에서 보기';pMore.onclick=e=>{e.preventDefault();close();window.filterFeed&&filterFeed(c.id)};
  panel.classList.add('on');panel.setAttribute('aria-hidden','false');city.classList.add('zoomed');
  setTimeout(()=>document.getElementById('pClose').focus({preventScroll:true}),50)}
function close(){const last=sel;sel=null;camT={x:w/2,y:h/2,z:1};panel.classList.remove('on');panel.setAttribute('aria-hidden','true');city.classList.remove('zoomed');last&&last.sign.focus({preventScroll:true})}
document.getElementById('pClose').addEventListener('click',close);
addEventListener('keydown',e=>{if(e.key==='Escape'&&sel)close()});
document.querySelectorAll('[data-open]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();city.scrollIntoView();open(CATS.find(c=>c.id===a.dataset.open))}));

let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{const s=sel;build();if(s)open(s)},120)});
build();requestAnimationFrame(frame);
})();
