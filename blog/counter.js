/* 방문자 수와 글별 조회수. Abacus(계정 없는 무료 카운터)를 쓴다.
   - 방문자: 브라우저당 하루 한 번만 센다 (전체 + 오늘)
   - 조회수: 글마다 세션당 한 번만 센다
   - localhost에서는 숫자를 올리지 않고 읽기만 한다
   - 카운터 서버가 응답하지 않으면 숫자를 숨긴다 */
var Counter=(function(){
  var API='https://abacus.jasoncameron.dev', NS='jiwonlee42-devblog';
  var local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  function today(){ // 한국 날짜 기준
    var d=new Date(Date.now()+9*3600e3); return d.toISOString().slice(0,10).replace(/-/g,'');
  }
  function key(s){return s.replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,60)}
  function call(op,k){
    var ctl=new AbortController(); var t=setTimeout(function(){ctl.abort()},8000);
    return fetch(API+'/'+op+'/'+NS+'/'+key(k),{signal:ctl.signal,cache:'no-store'})
      .then(function(r){clearTimeout(t); if(r.status===404)return {value:0}; if(!r.ok)throw 0; return r.json()})
      .then(function(d){return d.value|0});
  }
  // 브라우저 저장소가 막혀 있어도 동작하게
  function seen(store,k){try{return store.getItem(k)}catch(e){return '1'}}
  function mark(store,k){try{store.setItem(k,'1')}catch(e){}}
  function fmt(n){return n.toLocaleString('ko-KR')}

  // 사이트 방문: 오늘 처음 온 브라우저면 total과 오늘 카운터를 올린다
  function visit(){
    var d=today(), sk='visit:'+d, hit=!local && !seen(localStorage,sk);
    var op=hit?'hit':'get';
    return Promise.all([call(op,'visits'),call(op,'day-'+d)]).then(function(v){
      if(hit)mark(localStorage,sk); return {total:v[0],today:v[1]};
    });
  }
  // 글 조회: 이 세션에서 처음 연 글이면 올린다
  function view(id){
    var sk='view:'+id, hit=!local && !seen(sessionStorage,sk);
    return call(hit?'hit':'get','p-'+id).then(function(v){if(hit)mark(sessionStorage,sk); return v});
  }
  return {visit:visit, view:view, fmt:fmt};
})();
