import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fetchSource } from './sources.mjs';

const config=JSON.parse(await readFile('sources.json','utf8'));
const queue=Object.entries(config).flatMap(([key,urls])=>urls.map(url=>({key,url,hosts:new Set(urls.map(u=>new URL(u).hostname.replace(/^www\./,'')))})));
const results=[];
await mkdir('run-artifacts/source-check',{recursive:true});
async function worker(){
  while(queue.length){
    const {key,url,hosts}=queue.shift();
    const result=await fetchSource(url,hosts);
    results.push({key,url,ok:result.ok,characters:result.text?.length,error:result.error});
    if(result.ok)await writeFile(`run-artifacts/source-check/${key}-${results.length}.json`,JSON.stringify(result,null,2)+'\n');
    console.log(`${key}: ${result.ok?'readable official page':result.error}: ${url}`);
  }
}
await Promise.all([worker(),worker(),worker()]);
await writeFile('run-artifacts/source-check/report.json',JSON.stringify({checkedAt:new Date().toISOString(),results},null,2)+'\n');
console.log(`Readable: ${results.filter(r=>r.ok).length}/${results.length}. No AI extraction or published-data modification.`);
