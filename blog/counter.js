/* 방문자 수와 글별 조회수. GoatCounter(https://www.goatcounter.com)를 쓴다.
   - 세는 일은 GoatCounter의 count.js가 한다 (페이지마다 자동으로, localhost에서는 세지 않음)
   - 여기서는 공개 카운터 API로 숫자를 읽어 와서 보여 주기만 한다
   - GoatCounter 설정에서 "Allow adding visitor counts on your website"를 켜야 읽을 수 있다
   - 응답이 없으면 숫자를 숨긴다 */
var Counter=(function(){
  var CODE='';  // GoatCounter 사이트 이름 (https://<CODE>.goatcounter.com)
  var BASE=location.pathname.replace(/\/p\/[^/]+\/?$/,'/').replace(/[^/]*$/,''); // 블로그 루트 경로, 예: /dev-blog/
  function today(){ // 한국 날짜 기준
    return new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
  }
  function read(path,query){
    if(!CODE)return Promise.reject(new Error('no counter'));
    var ctl=new AbortController(), t=setTimeout(function(){ctl.abort()},8000);
    var url='https://'+CODE+'.goatcounter.com/counter/'+encodeURIComponent(path)+'.json'+(query||'');
    return fetch(url,{signal:ctl.signal,cache:'no-store'})
      .then(function(r){clearTimeout(t); if(r.status===404)return {count:'0'}; if(!r.ok)throw new Error(r.status); return r.json()})
      .then(function(d){return parseInt(String(d.count).replace(/[^0-9]/g,''),10)||0});
  }
  // 이 페이지 방문을 GoatCounter에 기록한다 (count.js가 localhost·봇은 알아서 건너뜀)
  if(CODE){
    var sc=document.createElement('script');
    sc.async=true; sc.src='https://gc.zgo.at/count.js';
    sc.setAttribute('data-goatcounter','https://'+CODE+'.goatcounter.com/count');
    document.head.appendChild(sc);
  }
  function fmt(n){return n.toLocaleString('ko-KR')}

  // 사이트 전체 방문자와 오늘 방문자
  function visit(){
    return Promise.all([read('TOTAL'), read('TOTAL','?start='+today()).catch(function(){return null})])
      .then(function(v){return {total:v[0],today:v[1]}});
  }
  // 글 조회수: 글 페이지 경로(/dev-blog/p/<id>/) 기준
  function view(id){return read(BASE+'p/'+id+'/')}

  return {visit:visit, view:view, fmt:fmt, code:CODE};
})();
