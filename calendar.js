/* World Fashion Week Calendar: embeddable render script.
   Drop <div id="fw-calendar"></div> into a page (e.g. Shopify) and load this JS.
   Assets may be pinned to a commit; live data has a separate URL. */
(function () {
  var BASE = (typeof window.FW_CAL_BASE === 'string') ? window.FW_CAL_BASE : 'https://cdn.jsdelivr.net/gh/nari4D/fashion-week-calendar@main';
  var DATA_URL = (typeof window.FW_CAL_DATA_URL === 'string') ? window.FW_CAL_DATA_URL : 'https://raw.githubusercontent.com/nari4D/fashion-week-calendar/main/data.json';
  var MAP_URL  = BASE + '/map.png';
  var STLABEL = { open: 'Accreditation open', amber: 'Accreditation not yet open', tbd: 'Next dates TBA', closed: 'Accreditation closed' };

  var CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;800&display=swap');
  #fw-calendar{--ink:#1b2029;--sub:#5f6672;--line:#e6e8ec;--accent:#e0345f;--blue:#2f6fed;--green:#12a56a;--amber:#e08a12;--gray:#8a909c;--closed:#a05561;--ig:#c13584;--sea:#eef3f9;--panel:#f6f7f9;
    font-family:"Noto Sans JP",-apple-system,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif;color:var(--ink);max-width:800px;margin:0 auto;font-size:16px;line-height:1.8;-webkit-font-smoothing:antialiased;}
  #fw-calendar *{box-sizing:border-box;}
  #fw-calendar .fw-h1{font-size:26px;font-weight:800;margin:0 0 2px;}
  #fw-calendar .fw-date{color:var(--accent);font-weight:800;font-size:14px;letter-spacing:.04em;}
  #fw-calendar .fw-tag{color:var(--sub);font-size:13px;margin-bottom:12px;}
  #fw-calendar .fw-mapbox{position:relative;width:100%;background:var(--sea);border:1px solid var(--line);border-radius:16px;padding:6px;}
  #fw-calendar .fw-mapwrap{position:relative;width:100%;}
  #fw-calendar .fw-mapimg{width:100%;display:block;border-radius:12px;}
  #fw-calendar .fw-ov{position:absolute;inset:0;width:100%;height:100%;}
  #fw-calendar .fw-dot{stroke:#fff;stroke-width:2;}
  #fw-calendar .fw-dot.open{fill:var(--green);}#fw-calendar .fw-dot.amber{fill:var(--amber);}#fw-calendar .fw-dot.tbd{fill:var(--gray);}#fw-calendar .fw-dot.closed{fill:var(--closed);}
  #fw-calendar .fw-ring{fill:none;stroke-width:2;}#fw-calendar .fw-ring.open{stroke:var(--green);}#fw-calendar .fw-ring.amber{stroke:var(--amber);}
  #fw-calendar .fw-lbl{font-size:13px;font-weight:800;fill:var(--ink);paint-order:stroke;stroke:#fff;stroke-width:3.5px;stroke-linejoin:round;cursor:pointer;}
  #fw-calendar .fw-pin,#fw-calendar .fw-hit,#fw-calendar .fw-lbl{cursor:pointer;}
  #fw-calendar .fw-pin:hover .fw-dot{stroke:var(--blue);}#fw-calendar .fw-pin:hover .fw-lbl{fill:var(--blue);}
  #fw-calendar .fw-pin.active .fw-dot{stroke:var(--blue);stroke-width:3;}
  #fw-calendar .fw-pin:active .fw-dot{stroke:var(--blue);stroke-width:4;}
  #fw-calendar .fw-pin:focus-visible .fw-dot{stroke:var(--blue);stroke-width:4;}
  #fw-calendar .fw-item:hover{border-color:var(--blue);box-shadow:0 2px 6px rgba(47,111,237,.18);}
  #fw-calendar .fw-item:active{transform:translateY(1px);background:#eef4ff;}
  #fw-calendar .fw-item:focus-visible,#fw-calendar a:focus-visible{outline:3px solid var(--blue);outline-offset:3px;}
  #fw-calendar a:active{color:#1645a0;background:#eef4ff;}
  #fw-calendar .fw-check{font-size:12px;color:var(--sub);margin-top:8px;}
  #fw-calendar .fw-summary{color:#aeb8c8;}
  #fw-calendar .fw-warning{color:#854d0e;background:#fff6df;border-radius:6px;padding:4px 7px;}
  #fw-calendar .fw-legend{display:flex;gap:18px;flex-wrap:wrap;justify-content:center;font-size:13px;color:var(--sub);margin:10px 0 14px;}
  #fw-calendar .fw-legend span{display:inline-flex;align-items:center;gap:6px;}
  #fw-calendar .fw-dl{width:11px;height:11px;border-radius:50%;display:inline-block;}
  #fw-calendar .fw-card{background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--blue);border-radius:12px;padding:14px 16px;margin:6px 0 20px;min-height:60px;}
  #fw-calendar .fw-card .n{font-weight:800;font-size:16px;}#fw-calendar .fw-card .m{font-size:14px;color:#3b4150;margin-top:4px;}#fw-calendar .fw-hint{color:var(--sub);font-size:14px;}
  #fw-calendar .fw-sec{font-size:19px;font-weight:800;margin:22px 0 12px;}
  #fw-calendar #fw-tl{max-height:375px;overflow-y:auto;border:1px solid var(--line);border-radius:14px;padding:4px 12px;background:#fff;margin-top:16px;}
  #fw-calendar #fw-tl::-webkit-scrollbar{width:10px;}
  #fw-calendar #fw-tl::-webkit-scrollbar-thumb{background:#d3d8e0;border-radius:8px;border:2px solid #fff;}
  #fw-calendar #fw-tl::-webkit-scrollbar-track{background:transparent;}
  #fw-calendar .fw-item{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:10px 0;box-shadow:0 1px 2px rgba(20,24,40,.04);cursor:pointer;}
  #fw-calendar .fw-item.est{background:#fafbfc;opacity:.92;}
  #fw-calendar .fw-item.hl{outline:2px solid var(--blue);outline-offset:2px;background:#eef4ff;transition:background .2s;}
  #fw-calendar .fw-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;}
  #fw-calendar .fw-d{font-weight:800;font-size:17px;color:var(--blue);}#fw-calendar .fw-item.est .fw-d{color:var(--gray);font-size:15px;}
  #fw-calendar .fw-nm{font-weight:800;font-size:16px;margin-top:4px;}#fw-calendar .fw-item.est .fw-nm{color:#6b7280;}
  #fw-calendar .fw-ct{color:var(--sub);font-size:13px;margin:1px 0 4px;}
  #fw-calendar .fw-ac{font-size:14px;color:#3b4150;}
  #fw-calendar .fw-lk{font-size:13px;margin-top:6px;display:flex;gap:14px;flex-wrap:wrap;}
  #fw-calendar a{color:var(--blue);text-decoration:none;}#fw-calendar a:hover{text-decoration:underline;}
  #fw-calendar .fw-ig{color:var(--ig);font-weight:700;}
  #fw-calendar .fw-bd{font-size:12px;font-weight:800;padding:3px 10px;border-radius:999px;white-space:nowrap;}
  #fw-calendar .fw-bd.open{background:#e5f6ee;color:var(--green);}#fw-calendar .fw-bd.amber{background:#fbf0dc;color:var(--amber);}#fw-calendar .fw-bd.tbd{background:#eef0f3;color:var(--gray);}#fw-calendar .fw-bd.closed{background:#f6e7ea;color:var(--closed);}
  /* prevent long URLs / emails from overflowing on any width */
  #fw-calendar{overflow-wrap:anywhere;word-break:normal;}
  #fw-calendar .fw-nm,#fw-calendar .fw-ac,#fw-calendar .fw-ct{overflow-wrap:anywhere;}
  #fw-calendar .fw-lk a{overflow-wrap:anywhere;max-width:100%;}
  /* --- mobile / responsive --- */
  @media (max-width:600px){
    #fw-calendar{font-size:15px;line-height:1.65;}
    #fw-calendar .fw-mapbox{padding:4px;border-radius:12px;}
    #fw-calendar .fw-lbl{font-size:22px;stroke-width:4.5px;}
    #fw-calendar .fw-dot{r:9px;}
    #fw-calendar .fw-ring{r:13px;stroke-width:2.5px;}
    #fw-calendar .fw-hit{r:26px;}
    #fw-calendar .fw-hint{font-size:12.5px;}
    #fw-calendar .fw-sec{font-size:17px;margin:16px 0 10px;}
    #fw-calendar #fw-tl{max-height:40vh;padding:2px 8px;border-radius:12px;}
    #fw-calendar .fw-item{padding:8px 10px;margin:6px 0;}
    #fw-calendar .fw-top{gap:6px;}
    #fw-calendar .fw-d{font-size:15px;}#fw-calendar .fw-item.est .fw-d{font-size:14px;}
    #fw-calendar .fw-nm{font-size:15px;}
    #fw-calendar .fw-ac{font-size:13px;}
    #fw-calendar .fw-bd{font-size:11px;padding:3px 9px;}
    #fw-calendar .fw-lk{gap:3px 8px;}
  }
  #fw-calendar .fw-item{padding:9px 12px;margin:7px 0;line-height:1.3;}
  #fw-calendar .fw-top{gap:6px;flex-wrap:nowrap;}
  #fw-calendar .fw-top .fw-d{font-size:15px;white-space:nowrap;}
  #fw-calendar .fw-nm{line-height:1.2;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}
  #fw-calendar .fw-ct{line-height:1.25;margin:2px 0 4px;}
  #fw-calendar .fw-ac{line-height:1.3;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}
  #fw-calendar .fw-lk{font-size:12px;line-height:1.3;gap:4px 10px;margin-top:5px;}
  #fw-calendar .fw-check{font-size:11px;line-height:1.25;margin-top:4px;}
  #fw-calendar .fw-item>.fw-check{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  #fw-calendar .fw-bd{font-size:11px;padding:2px 7px;}
  @media(max-width:600px){#fw-calendar .fw-item{padding:8px 10px;margin:6px 0;}#fw-calendar .fw-lk{gap:3px 8px;}}
  `;

  function h(tag, cls, html){ var e=document.createElement(tag); if(cls)e.className=cls; if(html!=null)e.innerHTML=html; return e; }
  function esc(value){ return String(value == null ? '' : value).replace(/\u2014/g,', ').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function safeUrl(value){ try{var u=new URL(value);return /^https?:$/.test(u.protocol)?u.href:'#';}catch(e){return '#';} }
  function ig(url){ return url ? '<a class="fw-ig" href="'+esc(safeUrl(url))+'" target="_blank" rel="noopener">📷 Instagram</a>' : ''; }
  function state(e){
    var check=e.check||{}, reg=e.registration||{}, checked=Date.parse(check.accreditationCheckedAt), now=Date.now();
    if(e.kind==='estimate') return {s:'tbd',label:'Estimate'};
    if(check.accreditationResult==='unreadable'||!Number.isFinite(checked)||checked>now||now-checked>48*3600000) return {s:'tbd',label:'Registration needs recheck'};
    if(reg.closesAt&&Date.parse(reg.closesAt)<now) return {s:'closed',label:STLABEL.closed};
    if(reg.opensAt&&Date.parse(reg.opensAt)>now) return {s:'amber',label:STLABEL.amber};
    if(reg.state==='individual') return {s:'amber',label:'Contact each show'};
    if(reg.state==='not_announced') return {s:'amber',label:'Registration dates TBA'};
    return {s:e.status,label:STLABEL[e.status]||'Registration needs recheck'};
  }
  function compactBadge(shown){
    var labels={'Accreditation open':'Open','Accreditation not yet open':'Not yet open','Accreditation closed':'Closed','Registration needs recheck':'Needs recheck','Registration dates TBA':'Dates TBA','Contact each show':'By show'};
    return labels[shown.label]||shown.label;
  }
  function shortDate(value){return value?value.slice(0,10).split('-').map(Number).join('.'):'';}
  function brief(e){
    var check=e.check||{}, reg=e.registration||{};
    var checkedAt=Date.parse(check.accreditationCheckedAt), current=Date.now();
    var registration='Press registration is unverified.';
    if(check.accreditationResult!=='unreadable'&&Number.isFinite(checkedAt)&&checkedAt<=current&&current-checkedAt<=48*3600000){
      if(reg.state==='upcoming') registration='Press registration: '+shortDate(reg.opensAt)+(reg.closesAt?'〜'+shortDate(reg.closesAt):' onwards')+'.';
      else if(reg.state==='open') registration=reg.closesAt?'Press registration closes '+shortDate(reg.closesAt)+'.':'Press registration is open.';
      else if(reg.state==='closed') registration='Press registration is closed.';
      else if(reg.state==='individual') registration='Request press access from each show.';
      else if(reg.state==='not_announced') registration='Press registration dates have not been announced.';
    }
    if(e.kind==='estimate') return check.error?'Next dates unverified. Official site unavailable.':check.datesResult==='unannounced'?'The organizer has not announced the next dates.':'Next dates are unverified. '+registration;
    return registration;
  }

  function boot(){
    var root=document.getElementById('fw-calendar'); if(!root) return;
    var style=document.createElement('style'); style.textContent=CSS; document.head.appendChild(style);
    root.innerHTML='<div class="fw-mapbox"><div class="fw-mapwrap"><img class="fw-mapimg" alt="World fashion week map" src="'+MAP_URL+'"><svg class="fw-ov" viewBox="185 0 815 548"></svg></div></div>'
      +'<div class="fw-hint" style="margin:12px 0">▲ Click a city pin on the map</div>'
      +'<div class="fw-check fw-summary" aria-live="polite"></div><div id="fw-tl"></div>';

    fetch(DATA_URL,{cache:'no-cache'}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}).then(function(data){if(!Array.isArray(data.events)||!Array.isArray(data.pins))throw new Error('Invalid data');render(root,data);})
      .catch(function(){ document.getElementById('fw-tl').innerHTML='<div class="fw-hint" style="padding:12px">Could not load data. Please reload in a little while.</div>'; });
  }

  function render(root,data){
    var NS='http://www.w3.org/2000/svg';
    var byKey={}; data.events.forEach(function(e){ byKey[e.key]=e; });
    var ov=root.querySelector('.fw-ov');
    var summary=root.querySelector('.fw-summary');
    summary.textContent='Last update attempt: '+(data.generated||'unknown');

    function select(k){
      root.querySelectorAll('.fw-pin').forEach(function(x){x.classList.remove('active');x.setAttribute('aria-pressed','false');});
      var pin=root.querySelector('.fw-pin[data-k="'+k+'"]'); if(pin){pin.classList.add('active');pin.setAttribute('aria-pressed','true');}
      var tl=document.getElementById('fw-tl'); var li=document.getElementById('fw-tl-'+k);
      if(tl&&li){
        var top=li.getBoundingClientRect().top - tl.getBoundingClientRect().top + tl.scrollTop;
        tl.scrollTo({top:Math.max(0,top-8),behavior:'smooth'});
        li.classList.add('hl'); setTimeout(function(){li.classList.remove('hl');},1600);
      }
    }

    // pins overlay
    data.pins.forEach(function(p){
      var shown=state(byKey[p.k]||{});
      var g=document.createElementNS(NS,'g'); g.setAttribute('class','fw-pin'); g.setAttribute('data-k',p.k);
      g.setAttribute('tabindex','0');g.setAttribute('role','button');g.setAttribute('aria-label',p.c+': '+shown.label);g.setAttribute('aria-pressed','false');
      g.addEventListener('click',function(){select(p.k);});
      g.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(p.k);}});
      function c(a){var n=document.createElementNS(NS,'circle');for(var k in a)n.setAttribute(k,a[k]);return n;}
      g.appendChild(c({class:'fw-hit',cx:p.x,cy:p.y,r:14,fill:'transparent'}));
      if(shown.s==='open'||shown.s==='amber') g.appendChild(c({class:'fw-ring '+shown.s,cx:p.x,cy:p.y,r:10}));
      g.appendChild(c({class:'fw-dot '+shown.s,cx:p.x,cy:p.y,r:6.5}));
      var t=document.createElementNS(NS,'text'); t.setAttribute('class','fw-lbl'); t.setAttribute('x',p.lx); t.setAttribute('y',p.ly); t.setAttribute('text-anchor',p.a); t.textContent=p.c;
      g.appendChild(t); ov.appendChild(g);
    });

    // timeline
    var tl=document.getElementById('fw-tl');
    data.events.slice().sort(function(a,b){return a.sort-b.sort;}).forEach(function(e){
      var shown=state(e), check=e.check||{};
      var div=h('div','fw-item'+(e.kind==='estimate'?' est':'')); div.id='fw-tl-'+e.key;
      div.setAttribute('tabindex','0');div.setAttribute('role','group');div.setAttribute('aria-label',e.name);
      div.innerHTML='<div class="fw-top"><span class="fw-d">'+esc(e.kind==='estimate'?'Next dates TBA':e.dateJP)+'</span><span class="fw-bd '+shown.s+'" title="'+esc(shown.label)+'">'+esc(compactBadge(shown))+'</span></div>'
        +'<div class="fw-nm" title="'+esc(e.name)+'">'+esc(e.name)+'</div><div class="fw-ct">'+esc(e.city)+' · '+esc(e.country)+'</div>'
        +'<div class="fw-ac">'+esc(brief(e))+'</div>'
        +'<div class="fw-lk"><a href="'+esc(safeUrl(e.link))+'" target="_blank" rel="noopener">Official site</a>'+ig(e.ig)+'</div>';
      var checked=h('div','fw-check');
      var datesChecked=check.datesCheckedAt, registrationChecked=check.accreditationCheckedAt;
      checked.textContent=datesChecked&&registrationChecked&&datesChecked.slice(0,10)===registrationChecked.slice(0,10)?'Dates & registration checked: '+shortDate(datesChecked):datesChecked?'Dates checked: '+shortDate(datesChecked):registrationChecked?'Registration checked: '+shortDate(registrationChecked):'Official check unavailable';
      checked.title='Dates checked: '+(datesChecked||'unavailable')+'; Registration checked: '+(registrationChecked||'unavailable');
      div.appendChild(checked);
      var links=div.querySelector('.fw-lk'), seen={};seen[e.link]=true;
      [{sources:check.dateSources,label:'Dates'},{sources:check.accreditationSources,label:'Registration'}].forEach(function(group){var source=(group.sources||[]).find(function(s){return !seen[s.url];});if(!source)return;seen[source.url]=true;var link=h('a');link.href=safeUrl(source.url);link.textContent=group.label;link.target='_blank';link.rel='noopener';links.appendChild(link);});
      div.addEventListener('click',function(ev){ if(!ev.target.closest('a')) select(e.key); });
      div.addEventListener('keydown',function(ev){if(ev.target===div&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();select(e.key);}});
      tl.appendChild(div);
    });
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
