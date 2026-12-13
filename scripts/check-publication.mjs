import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';

export const LIVE_DATA_URL = 'https://raw.githubusercontent.com/nari4D/fashion-week-calendar/main/data.json';
export async function checkPublication(expected, { fetcher = fetch, now = new Date().toISOString(), pageUrl = 'https://oinari.fashion/pages/fashion-week-calendar' } = {}) {
  const problems = [], warnings = [];
  async function get(url) {
    const response = await fetcher(url,{cache:'no-cache',signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return response;
  }
  try {
    const html = await (await get(pageUrl)).text();
    const {document} = parseHTML(html);
    if (!document.querySelector('#fw-calendar')) problems.push('Calendar container missing from Shopify page');
    const scripts = [...document.querySelectorAll('script')];
    const inline = scripts.filter(s=>!s.hasAttribute('src')).map(s=>s.textContent).join('\n');
    const dataSetting = [...inline.matchAll(/window\.FW_CAL_DATA_URL\s*=\s*['"]([^'"]+)['"]/g)].at(-1)?.[1];
    if (dataSetting !== LIVE_DATA_URL) problems.push('Shopify must explicitly set FW_CAL_DATA_URL to live main data');
    const renderers = scripts.map(s=>s.getAttribute('src')).filter(s=>s&&/\/fashion-week-calendar@[^/]+\/calendar\.js(?:\?|$)/.test(s));
    if (renderers.length !== 1) problems.push('Expected exactly one calendar renderer script');
    else {
      const script = await (await get(new URL(renderers[0],pageUrl).href)).text();
      if (!script.includes('window.FW_CAL_DATA_URL')) problems.push('Shopify is loading an old renderer without separate live-data support');
    }
    const served = await (await get(LIVE_DATA_URL)).json();
    if (JSON.stringify(served) !== JSON.stringify(expected)) problems.push('Served data differs from the latest repository data');
    const last = Date.parse(served.update?.attemptedAt);
    if (!Number.isFinite(last)||last>Date.parse(now)||Date.parse(now)-last>36*3600000) problems.push('No recorded update attempt in the past 36 hours');
    if (served.update?.problems?.length) problems.push(...served.update.problems);
    for (const event of served.events||[]) {
      const check = event.check||{};
      const datesChecked = Date.parse(check.datesCheckedAt), registrationChecked = Date.parse(check.accreditationCheckedAt), instant = Date.parse(now);
      if (!['confirmed','unannounced'].includes(check.datesResult)||!['open','upcoming','closed','not_announced','individual'].includes(check.accreditationResult)||!Number.isFinite(datesChecked)||!Number.isFinite(registrationChecked)||datesChecked>instant||registrationChecked>instant||instant-datesChecked>9*86400000||instant-registrationChecked>48*3600000) warnings.push(`${event.city}: latest official information needs review`);
    }
  } catch (error) { problems.push(error.message); }
  return {checkedAt:now,ok:problems.length===0,problems,warnings};
}
async function main(){
  const expected=JSON.parse(await readFile('data.json','utf8'));
  const report=await checkPublication(expected);
  await mkdir('run-artifacts',{recursive:true});
  await writeFile('run-artifacts/publication.json',JSON.stringify(report,null,2)+'\n');
  console.log(report.ok?'Live publication matches current data':report.problems.join('\n'));
  if(report.warnings.length)console.log('Official information still unavailable:\n'+report.warnings.join('\n'));
  if(!report.ok)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
