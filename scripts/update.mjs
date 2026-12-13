import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { collectSources } from './sources.mjs';
import { checkExtraction, makePrompt, schema } from './extraction.mjs';
import { applyExtraction, validateData } from './calendar-data.mjs';

export function extractWithClaude(prompt, { spawnProcess = spawn } = {}) {
  return new Promise((resolve,reject) => {
    // Do not use --bare: it ignores CLAUDE_CODE_OAUTH_TOKEN and requires API billing.
    const args = ['--no-chrome','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','-p','Extract official event dates and press/photographer registration facts from stdin.','--tools','','--output-format','json','--json-schema',JSON.stringify(schema),'--max-turns','3','--no-session-persistence'];
    const child = spawnProcess('claude', args, { stdio: ['pipe','pipe','pipe'], shell: false });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Extraction timed out after 120 seconds')); }, 120000);
    child.stdout.on('data', chunk => { stdout += chunk; if (stdout.length > 1000000) child.kill(); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000); });
    child.stdin.on('error', () => {});
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      try {
        let response;
        try { response = JSON.parse(stdout); } catch { /* Include diagnostic text below. */ }
        const detail = String(response?.result || response?.errors?.join?.('; ') || stderr || stdout).replace(/sk-ant-\S+/g,'[redacted]').slice(0,1800);
        if (code !== 0) throw new Error(`Claude exited ${code}: ${detail}`);
        if (!response || response.is_error || !response.structured_output) throw new Error(`Claude did not return a successful structured result: ${detail}`);
        resolve(response.structured_output);
      } catch (error) { reject(error); }
    });
    child.stdin.end(prompt);
  });
}

export async function updateData(before, config, { now, mode, instructions, collect = collectSources, extract = extractWithClaude, artifact = async () => {} }) {
  if (!['full','registration'].includes(mode)) throw new Error('Unknown update mode');
  const after = structuredClone(before), results = [], problems = [];
  let readableEvents = 0;
  for (let i = 0; i < before.events.length; i++) {
    const event = before.events[i];
    let pages = [], stage = 'configuration';
    try {
      if (!config[event.key]?.length) throw new Error('Official source configuration missing');
      stage = 'sources';
      pages = await collect(config[event.key],mode);
      stage = 'recording';
      await artifact(`${event.key}-sources.json`,pages);
      stage = 'sources';
      if (!pages.some(p => p.ok)) throw new Error('No readable official page');
      readableEvents++;
      stage = 'extraction';
      const result = checkExtraction(await extract(makePrompt(event,pages,now,mode,instructions)),pages);
      after.events[i] = applyExtraction(event,result,now);
      await artifact(`${event.key}-extraction.json`,result);
      const complete = result.dates.state !== 'unreadable' && result.accreditation.state !== 'unreadable';
      results.push({ key:event.key, city:event.city, complete, dates:result.dates.state, accreditation:result.accreditation.state, failedSources:pages.filter(p=>!p.ok).map(p=>({url:p.url,error:p.error})) });
    } catch (error) {
      after.events[i].check = { ...event.check, attemptedAt:now, datesResult:'unreadable', accreditationResult:'unreadable', error:'Official information could not be refreshed.' };
      results.push({key:event.key,city:event.city,complete:false,error:error.message});
      if(stage !== 'sources')problems.push(`${event.city}: ${stage} failed: ${error.message}`);
    }
    console.log(`${event.key}: ${results.at(-1).complete ? 'checked official evidence' : 'needs attention'}`);
  }
  for (const pin of after.pins) pin.s = after.events.find(e=>e.key===pin.k).status;
  after.generated = now.slice(0,10);
  if(!readableEvents)problems.push('No official source could be read for any event.');
  const warnings=results.filter(r=>!r.complete).map(r=>`${r.city}: official information could not be fully refreshed`);
  after.update = { attemptedAt:now, mode, total:results.length, complete:results.filter(r=>r.complete).length, problems };
  const report={attemptedAt:now,mode,results,problems,warnings};
  await artifact('report.json',report);
  validateData(before,after);
  return { data:after, report };
}

async function main() {
  const now = new Date().toISOString();
  const japanDay = new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'Asia/Tokyo'}).format(new Date(now));
  const mode = process.env.UPDATE_MODE || (process.env.GITHUB_EVENT_NAME === 'push' || japanDay === 'Sun' ? 'full' : 'registration');
  const before = JSON.parse(await readFile('data.json','utf8'));
  const config = JSON.parse(await readFile('sources.json','utf8'));
  const instructions = await readFile('update-prompt.md','utf8');
  await mkdir('run-artifacts',{recursive:true});
  const artifact = (name,value) => writeFile(`run-artifacts/${name}`,JSON.stringify(value,null,2)+'\n');
  const {data,report} = await updateData(before,config,{now,mode,instructions,artifact});
  await artifact('report.json',report);
  await artifact('data.next.json',data);
  await writeFile('run-artifacts/data.publish.json',JSON.stringify(data,null,2)+'\n');
  await rename('run-artifacts/data.publish.json','data.json');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error=>{console.error(error.message);process.exitCode=1;});
