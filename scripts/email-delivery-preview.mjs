// Local-only delivery test. Keys stay in process memory; only sample orders exist.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {orderTools} from '../netlify/lib/shop-orders.mjs';
const origin='http://127.0.0.1:8878',session=randomBytes(32).toString('hex');
const records=new Map();let revision=0,configured=false;
const env={SHOP_ORDERS_ENABLED:'1',SHOP_EMAIL_ENABLED:'1',SHOP_ORDERS_KEY:randomBytes(32).toString('hex'),SHOP_MODE:'test',CONTEXT:'dev',SHOP_ORIGIN:origin,SHOP_EMAIL_FROM:'Areté <shop@orders.floatarete.com>',SHOP_EMAIL_REPLY_TO:'theteam@floatarete.com',SHOP_ORDER_EMAIL:'theteam@floatarete.com',SHOP_EMAIL_TEST_RECIPIENT:'theteam@floatarete.com'};
const store={getWithMetadata:async key=>structuredClone(records.get(key)||null),setJSON:async(key,data,condition={})=>{const old=records.get(key);if(condition.onlyIfNew&&old || condition.onlyIfMatch&&condition.onlyIfMatch!==old?.etag)return {modified:false};records.set(key,{data:structuredClone(data),etag:String(++revision)});return {modified:true};},list:async function*({prefix}){yield {blobs:[...records.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key}))};}};
const service=orderTools({store,env});
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const setup=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Areté · Private email test setup</title><style>body{font:16px system-ui;background:#f3f5f2;color:#263e3a;max-width:650px;margin:60px auto;padding:24px}input,button{font:inherit;padding:12px}button{background:#284e45;color:white;border:0}label{display:block;margin:24px 0}input{display:block;width:90%;margin-top:10px}</style><h1>Private email test setup</h1><p>This local test sends sample order emails only to theteam@floatarete.com. It contains no real customer orders.</p><form><label>Email service key<input type="password" autocomplete="off" required></label><button>Connect for local testing</button></form><p role="status"></p><script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=document.querySelector('input');const key=input.value;input.value='';const response=await fetch('/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});document.querySelector('[role=status]').textContent=response.ok?'Connected. Opening the sample Orders page…':'Connection could not be configured.';if(response.ok)location.href='/orders.html';};</script></html>`;
createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin);
  if(req.headers.host!=='127.0.0.1:8878'){json(res,403,{error:'Local access only.'});return;}
  if(req.method==='POST'&&req.headers.origin!==origin){json(res,403,{error:'Use the local test page.'});return;}
  if(url.pathname==='/setup'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end(setup);return;}
  if(url.pathname==='/setup'&&req.method==='POST'){
   if(configured){json(res,409,{error:'Already configured.'});return;}
   let raw='';for await(const part of req){raw+=part;if(raw.length>2000){json(res,413,{error:'Too large.'});return;}}
   const data=JSON.parse(raw);if(typeof data.key!=='string'||!/^re_[A-Za-z0-9_]{15,}$/.test(data.key)){json(res,400,{error:'Invalid key.'});return;}
   env.RESEND_API_KEY=data.key;configured=true;
   res.setHeader('Set-Cookie',`arete_email_test=${session}; HttpOnly; SameSite=Strict; Path=/`);json(res,200,{configured:true});return;
  }
  const supplied=req.headers.cookie?.split('; ').find(x=>x.startsWith('arete_email_test='))?.slice('arete_email_test='.length)||'';
  const authorized=supplied.length===session.length&&timingSafeEqual(Buffer.from(supplied),Buffer.from(session));
  if(!configured||!authorized){res.writeHead(303,{Location:'/setup'});res.end();return;}
  if(url.pathname==='/.netlify/functions/shop'){
   let raw='';for await(const part of req){raw+=part;if(raw.length>12000){json(res,413,{error:'Too large.'});return;}}
   const headers=new Headers(req.headers);headers.set('authorization','Bearer '+env.SHOP_ORDERS_KEY);
   const result=await service.handle(new Request(url,{method:req.method,headers,...(req.method==='POST'?{body:raw}:{})}));
   res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());return;
  }
  if(!['/orders.html','/orders.js'].includes(url.pathname)){json(res,404,{error:'Not found.'});return;}
  let content=await readFile(new URL('..'+url.pathname,import.meta.url),'utf8');
  if(url.pathname==='/orders.html')content=content.replace('</script></html>','</script><script>document.getElementById("login").hidden=true;document.getElementById("filters").hidden=false;document.getElementById("test-email-controls").hidden=false;document.querySelector("main").insertAdjacentHTML("afterbegin","<p><strong>LOCAL EMAIL TEST · Sample orders only. Sends real test messages only to the team inbox.</strong></p>");load();</script></html>');
  res.writeHead(200,{'Content-Type':url.pathname.endsWith('.js')?'text/javascript':'text/html','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(content);
 }catch{json(res,500,{error:'Local test failed. No credentials were logged.'});}
}).listen(8878,'127.0.0.1',()=>console.log(origin+'/setup (local sample email testing only)'));
