import http from 'node:http';
import { readFile } from 'node:fs/promises';

const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OINARI calendar local preview</title><style>body{margin:0;padding:24px;background:#10110d;color:#fff;font:16px system-ui}h1{font-size:20px;margin:0 auto 24px;max-width:800px}</style><h1>Local preview: existing repository data, with no new official checks</h1><div id="fw-calendar"></div><script>window.FW_CAL_BASE='';window.FW_CAL_DATA_URL='/data.json';</script><script src="/calendar.js" defer></script></html>`;
const allowed={'/calendar.js':['calendar.js','text/javascript; charset=utf-8'],'/data.json':['data.json','application/json; charset=utf-8'],'/map.png':['map.png','image/png']};
http.createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(req.method!=='GET'){res.writeHead(405);return res.end();}
    if(path==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(req.url.includes('live=1')?html.replace("window.FW_CAL_DATA_URL='/data.json';",''):html);}
    if(path==='/production'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Production embed local preview</title><style>body{margin:0;padding:24px;background:#10110d;color:#fff;font:16px system-ui}</style><p>Local preview of the replacement embed. Shopify has not been changed.</p>'+await readFile('embed/shopify-production.liquid','utf8')+'</html>');}
    if(!allowed[path]){res.writeHead(404);return res.end();}
    const [file,type]=allowed[path];
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(await readFile(file));
  }catch{res.writeHead(500);res.end('Preview could not load');}
}).listen(4317,'127.0.0.1',()=>console.log('Local preview http://127.0.0.1:4317'));
