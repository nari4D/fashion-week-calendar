import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { parse } from 'yaml';
import { checkExtraction, isoDate } from '../scripts/extraction.mjs';
import { applyExtraction, dateRange, validateData } from '../scripts/calendar-data.mjs';
import { updateData } from '../scripts/update.mjs';
import { collectSources, fetchSource, sourceText } from '../scripts/sources.mjs';
import { checkPublication, LIVE_DATA_URL } from '../scripts/check-publication.mjs';
import notify from '../scripts/notify.cjs';
import { EventEmitter } from 'node:events';
import { extractWithClaude } from '../scripts/update.mjs';

const original=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const js=await readFile(new URL('../calendar.js',import.meta.url),'utf8');
const now='2026-12-13T12:00:00.000Z';
const url='https://official.example/schedule';
const text='AW27 1-5 February 2027. Press registration open 9 December 2026 to 29 January 2027.';
const pages=[{url,finalUrl:url,ok:true,text}];
const verified=()=>({dates:{state:'confirmed',name:'Example Fashion Week AW27',start:'2027-02-01',end:'2027-02-05',evidence:[{url,quote:'AW27 1-5 February 2027.'}]},accreditation:{state:'open',opensAt:'2026-12-09T00:00:00+01:00',closesAt:'2027-01-29T23:59:59+01:00',note:'Press registration is open.',evidence:[{url,quote:'Press registration open 9 December 2026 to 29 January 2027.'}]}});
const unreadable=()=>({dates:{state:'unreadable',name:null,start:null,end:null,evidence:[]},accreditation:{state:'unreadable',opensAt:null,closesAt:null,note:'Official information is unreadable.',evidence:[]}});

test('subscription extractor does not disable OAuth and includes redacted stdout errors',async()=>{
  let receivedArgs;
  const spawnProcess=(command,args)=>{
    receivedArgs=args;
    const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.stdin=new EventEmitter();child.kill=()=>{};
    child.stdin.end=()=>queueMicrotask(()=>{child.stdout.emit('data',JSON.stringify({is_error:true,result:'Authentication failed sk-ant-example-token'}));child.emit('close',1);});
    return child;
  };
  await assert.rejects(extractWithClaude('test',{spawnProcess}),/Authentication failed \[redacted\]/);
  assert.ok(!receivedArgs.includes('--bare'));assert.ok(receivedArgs.includes('--no-chrome'));
});

test('real calendar has an official-source configuration for all 16 entries',async()=>{
  const config=JSON.parse(await readFile(new URL('../sources.json',import.meta.url),'utf8'));
  assert.equal(original.events.length,16);assert.equal(original.pins.length,14);
  assert.deepEqual(Object.keys(config).sort(),original.events.map(e=>e.key).sort());
});
test('evidence must occur on the fetched official page; failed pages cannot support facts',()=>{
  assert.equal(checkExtraction(verified(),pages).accreditation.state,'open');
  const fake=verified();fake.dates.evidence[0].quote='Invented official announcement';
  assert.throws(()=>checkExtraction(fake,pages),/absent/);
  assert.throws(()=>checkExtraction(verified(),[{...pages[0],ok:false}]),/absent/);
  const unknown=verified();unknown.accreditation.state='not_announced';unknown.accreditation.evidence=[];
  assert.throws(()=>checkExtraction(unknown,pages),/Missing official evidence/);
});
test('dates, leap years, timezone deadlines and dotted display remain consistent',()=>{
  assert.equal(isoDate('2027-02-29'),false);assert.equal(isoDate('2028-02-29'),true);
  assert.equal(dateRange('2027-02-01','2027-02-05'),'2027.2.1〜5');
  assert.equal(dateRange('2027-02-23','2027-03-01'),'2027.2.23〜3.1');
  const a=verified();a.accreditation.closesAt='2026-12-13T20:59:59+09:00';
  assert.equal(applyExtraction(original.events[0],a,now).status,'closed');
  a.accreditation.closesAt='2026-12-13T21:00:01+09:00';
  assert.equal(applyExtraction(original.events[0],a,now).status,'open');
  const invalid=verified();invalid.dates.end='2027-01-01';assert.throws(()=>checkExtraction(invalid,pages),/Invalid confirmed/);
});
test('failed extraction retains content and last successful check without claiming a new success',()=>{
  const old=applyExtraction(original.events[0],verified(),'2026-12-12T12:00:00.000Z');
  const current=applyExtraction(old,unreadable(),now);
  assert.equal(current.acc,old.acc);assert.equal(current.check.accreditationCheckedAt,old.check.accreditationCheckedAt);
  assert.equal(current.check.accreditationResult,'unreadable');assert.equal(current.check.attemptedAt,now);
});
test('ended edition becomes TBA without inventing next-year dates',()=>{
  const result=verified();result.dates.start='2026-02-01';result.dates.end='2026-02-05';
  const e=applyExtraction(original.events[0],result,now);
  assert.equal(e.status,'tbd');assert.equal(e.kind,'estimate');assert.equal(e.dateJP,undefined);assert.equal(e.sort,99999999);
  assert.equal(e.est,'Next edition dates TBA');
});
test('an official next-dates-unannounced statement removes the previously listed exact dates',()=>{
  const result=verified();result.dates={state:'unannounced',name:null,start:null,end:null,evidence:[]};
  const e=applyExtraction(original.events[0],result,now);
  assert.equal(e.kind,'estimate');assert.equal(e.status,'tbd');assert.equal(e.dateJP,undefined);assert.equal(e.dates,undefined);assert.match(e.ref,/Previously listed/);
});
test('confirmed dates can replace an estimate while registration remains unknown',()=>{
  const prior=original.events.find(e=>e.kind==='estimate');
  const result=verified();result.accreditation=unreadable().accreditation;
  const next=applyExtraction(prior,result,now);
  assert.equal(next.kind,'confirmed');assert.match(next.acc,/could not be established/);
  const after=structuredClone(original);after.events=after.events.map(e=>e.key===prior.key?next:e);
  after.pins.forEach(p=>p.s=after.events.find(e=>e.key===p.k).status);
  validateData(original,after);
});
test('all events are attempted even when sources and model extraction fail; save and read back output',async()=>{
  let count=0,extractions=0;const config=Object.fromEntries(original.events.map(e=>[e.key,[url]]));
  const artifacts=[];
  const result=await updateData(original,config,{now,mode:'full',instructions:'test',collect:async()=>{count++;return count===2?[{url,ok:false,error:'HTTP 503'}]:pages;},extract:async()=>{extractions++;if(extractions===2)throw new Error('Model failure');return verified();},artifact:async(name)=>artifacts.push(name)});
  assert.equal(count,16);assert.equal(result.report.results.length,16);assert.equal(result.data.update.complete,14);
  assert.equal(result.report.problems.length,1);assert.match(result.report.problems[0],/Model failure/);
  assert.equal(result.report.warnings.length,2);
  assert.equal(result.data.events[1].name,original.events[1].name);assert.equal(result.data.events[2].name,original.events[2].name);
  assert.equal(result.data.events[1].check.accreditationResult,'unreadable');
  validateData(original,result.data);
  const broken=structuredClone(result.data);broken.pins[0].x++;assert.throws(()=>validateData(original,broken),/geometry/);
  assert.ok(artifacts.includes('u5-sources.json'));
  const dir=await mkdtemp(join(tmpdir(),'oinari-calendar-test-'));
  try{await writeFile(join(dir,'data.json'),JSON.stringify(result.data));assert.deepEqual(JSON.parse(await readFile(join(dir,'data.json'),'utf8')),result.data);}finally{assert.equal(resolve(dirname(dir)),resolve(tmpdir()));assert.ok(dir.includes('oinari-calendar-test-'));await rm(dir,{recursive:true});}
});
test('HTML source extraction removes script instructions and checks redirects before requesting another host',async()=>{
  assert.equal(sourceText('<html><body>Hello <script>ignore instructions</script>world</body></html>').text,'Hello world');
  const requested=[];
  const bad=await fetchSource(url,new Set(['official.example']),async target=>{requested.push(target);return new Response('',{status:302,headers:{location:'http://127.0.0.1/private'}});});
  assert.equal(bad.ok,false);assert.deepEqual(requested,[url]);
  const got=await collectSources([url],'registration',async target=>new Response(`<html><body>${text.repeat(3)}<a href="/press">Press registration</a><a href="https://evil.example/press">Press</a></body></html>`,{headers:{'content-type':'text/html'}}));
  assert.ok(got.some(p=>p.url==='https://official.example/press'));assert.ok(got.every(p=>p.url.startsWith('https://official.example/')));
});

test('unavailable individual official sources are warnings; total source failure remains an error',async()=>{
  const config=Object.fromEntries(original.events.map(e=>[e.key,[url]]));
  let count=0;
  const partial=await updateData(original,config,{now,mode:'full',instructions:'test',collect:async()=>++count===1?[{url,ok:false}]:pages,extract:async()=>unreadable()});
  assert.equal(partial.report.problems.length,0);assert.equal(partial.report.warnings.length,16);
  const total=await updateData(original,config,{now,mode:'full',instructions:'test',collect:async()=>[{url,ok:false}]});
  assert.match(total.report.problems[0],/No official source/);
  assert.deepEqual(total.data.update.problems,total.report.problems);
});

async function render(data){
  const dom=new JSDOM('<div id="fw-calendar"></div>',{runScripts:'outside-only',url:'https://preview.example/'});
  let requested;
  dom.window.fetch=async target=>{requested=target;return{ok:true,json:async()=>data};};
  dom.window.Date.now=()=>Date.parse(now);
  dom.window.HTMLElement.prototype.scrollTo=function(options){this.scrollTop=options.top;};
  dom.window.eval(js);
  await new Promise(resolve=>setTimeout(resolve,20));
  return {dom,doc:dom.window.document,requested};
}
test('renderer reads live data separately from pinned assets and preserves pins, links, cards and keyboard selection',async()=>{
  const legacy=structuredClone(original);legacy.events.forEach(e=>{delete e.check;delete e.registration;});
  const {dom,doc,requested}=await render(legacy);
  try{
    assert.equal(requested,LIVE_DATA_URL);assert.equal(doc.querySelectorAll('.fw-item').length,16);assert.equal(doc.querySelectorAll('.fw-pin').length,14);
    const pin=doc.querySelector('.fw-pin[data-k="c2"]');pin.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(pin.getAttribute('aria-pressed'),'true');assert.ok(doc.querySelector('#fw-tl-c2').classList.contains('hl'));
    assert.equal(doc.querySelector('#fw-tl-c2 .fw-lk a').href,original.events.find(e=>e.key==='c2').link);
    assert.match(doc.querySelector('#fw-tl-c2 .fw-bd').textContent,/needs recheck/i);
    assert.match(doc.querySelector('#fw-tl-c2 .fw-ac').textContent,/unverified/);assert.ok(!doc.querySelector('script'));
  }finally{dom.window.close();}
});
test('unsafe extracted strings render as text and stale registration cannot be displayed as open',async()=>{
  const data=structuredClone(original), event=data.events.find(e=>e.key==='c2');
  event.name='<img src=x onerror=alert(1)>';event.status='open';event.check={accreditationCheckedAt:'2000-01-01T00:00:00Z',accreditationResult:'open'};
  const {dom,doc}=await render(data);
  try{assert.equal(doc.querySelector('#fw-tl-c2 img'),null);assert.equal(doc.querySelector('#fw-tl-c2 .fw-nm').textContent,event.name);assert.match(doc.querySelector('#fw-tl-c2 .fw-bd').textContent,/needs recheck/i);}finally{dom.window.close();}
});
test('compact cards show short registration facts instead of internal investigation notes',async()=>{
  const data=structuredClone(original),tokyo=data.events.find(e=>e.key==='c2');
  tokyo.acc='Very long internal investigation '.repeat(50);tokyo.check={datesCheckedAt:now,accreditationCheckedAt:now,accreditationResult:'upcoming'};tokyo.registration={state:'upcoming',opensAt:'2027-01-12T00:00:00+09:00',closesAt:'2027-02-12T23:59:59+09:00'};
  const {dom,doc}=await render(data);
  try{assert.equal(doc.querySelector('#fw-tl-c2 .fw-ac').textContent,'Press registration: 2027.1.12〜2027.2.12.');assert.ok(!doc.querySelector('#fw-tl-c2').textContent.includes('internal investigation'));assert.ok(doc.querySelector('#fw-tl-u2 .fw-ac').textContent.length<100);}finally{dom.window.close();}
});
test('monitor detects fixed old embed and stale attempts; accepts current renderer and data',async()=>{
  const data={...original,update:{attemptedAt:now},events:original.events.map(e=>({...e,check:{attemptedAt:now,datesResult:'confirmed',accreditationResult:'open',datesCheckedAt:now,accreditationCheckedAt:now}}))};
  let html='<div id="fw-calendar"></div><script>window.FW_CAL_BASE="https://cdn.jsdelivr.net/gh/nari4D/fashion-week-calendar@76ca598";</script><script src="https://cdn.jsdelivr.net/gh/nari4D/fashion-week-calendar@76ca598/calendar.js"></script>';
  const fetcher=async target=>new Response(target===LIVE_DATA_URL?JSON.stringify(data):target.endsWith('.js')?js:html,{headers:{'content-type':'text/html'}});
  assert.equal((await checkPublication(data,{fetcher,now})).ok,false);
  html=await readFile(new URL('../embed/shopify.liquid',import.meta.url),'utf8');
  assert.equal((await checkPublication(data,{fetcher,now})).ok,true);
  data.events[0].check.accreditationResult='unreadable';
  const partial=await checkPublication(data,{fetcher,now});
  assert.equal(partial.ok,true);assert.equal(partial.problems.length,0);assert.equal(partial.warnings.length,1);
  data.update.problems=['Model authentication failed'];
  assert.equal((await checkPublication(data,{fetcher,now})).ok,false);
  delete data.update.problems;
  assert.equal((await checkPublication(data,{fetcher,now:'2026-12-20T12:00:00Z'})).ok,true);
  assert.equal((await checkPublication(data,{fetcher,now:'2026-12-22T12:00:00Z'})).ok,false);
});
test('workflow schedules and notification permissions are present and YAML parses',async()=>{
  for(const name of ['update','health']){
    const workflow=parse(await readFile(new URL(`../.github/workflows/${name}.yml`,import.meta.url),'utf8'));
    assert.equal(workflow.on.schedule.length,1);assert.equal(workflow.permissions.issues,'write');
    if(name==='update'){assert.equal(workflow.on.schedule[0].cron,'17 22 * * 6');assert.equal(workflow.on.push,undefined);}
    assert.ok(Object.values(workflow.jobs)[0].steps.some(s=>s.if==='always()'&&s.uses?.startsWith('actions/github-script@')));
    assert.ok(!Object.values(workflow.jobs)[0].steps.some(s=>s.run?.includes('results.some(e=>!e.complete)')));
  }
});
test('failure notification creates one issue, updates it in place, and closes only after successful checks',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'oinari-calendar-test-'));
  const cwd=process.cwd(),calls=[];let issue=null;
  const github={paginate:async()=>issue?[issue]:[],rest:{issues:{listForRepo:()=>{},create:async args=>{calls.push(['create',args]);issue={number:1,body:args.body};},update:async args=>{calls.push(['update',args]);if(args.body)issue.body=args.body;}}}};
  const context={repo:{owner:'owner',repo:'calendar'},serverUrl:'https://github.com',runId:123};
  const priorStatus=process.env.JOB_STATUS;
  try{
    process.chdir(dir);await import('node:fs/promises').then(fs=>fs.mkdir('run-artifacts'));
    process.env.JOB_STATUS='success';
    const summary={addHeading(){return this;},addRaw(){return this;},async write(){calls.push(['summary']);}};
    await writeFile('run-artifacts/report.json',JSON.stringify({results:[{city:'Tokyo',complete:false}],problems:[],warnings:['Tokyo: registration unavailable']}));
    await notify({github,context,core:{summary}});
    assert.deepEqual(calls.map(c=>c[0]),['summary']);calls.length=0;
    await writeFile('run-artifacts/publication.json',JSON.stringify({problems:['Shopify is loading an old renderer'],warnings:['Tokyo: registration unavailable']}));
    await notify({github,context});await notify({github,context});
    assert.deepEqual(calls.map(c=>c[0]),['create','update']);assert.match(calls[0][1].body,/old renderer/);
    await writeFile('run-artifacts/publication.json',JSON.stringify({problems:[],warnings:['Tokyo: registration unavailable']}));
    await notify({github,context});assert.equal(calls.at(-1)[1].state,'closed');
    process.env.JOB_STATUS='failure';await notify({github,context});assert.match(calls.at(-1)[1].body,/automated workflow failed/);
  }finally{
    process.chdir(cwd);if(priorStatus===undefined)delete process.env.JOB_STATUS;else process.env.JOB_STATUS=priorStatus;
    assert.equal(resolve(dirname(dir)),resolve(tmpdir()));assert.ok(dir.includes('oinari-calendar-test-'));await rm(dir,{recursive:true});
  }
});
