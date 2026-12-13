import { readFile,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { updateData } from './update.mjs';

if(!process.argv[2])throw new Error('Pass the directory containing saved source and extraction records');
const dir=resolve(process.argv[2]);
const before=JSON.parse(await readFile('data.json','utf8'));
const config=JSON.parse(await readFile('sources.json','utf8'));
const read=(name)=>readFile(join(dir,name),'utf8').then(JSON.parse);
const {data,report}=await updateData(before,config,{
  now:new Date().toISOString(),mode:'full',instructions:await readFile('update-prompt.md','utf8'),
  collect:async urls=>read(Object.keys(config).find(k=>config[k][0]===urls[0])+'-sources.json'),
  extract:async prompt=>read(prompt.match(/"key":"([^"]+)"/)[1]+'-extraction.json')
});
await writeFile(join(dir,'replayed-data.json'),JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify(report));
console.log('Replayed saved records through validation. No published data was changed.');
