// Loopback-only prelaunch checks. No payment creation and no credentials on disk.
import {createServer} from 'node:http';
import Stripe from 'stripe';
import {orderEmail} from '../netlify/lib/shop-emails.mjs';
const origin='http://127.0.0.1:8879';
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Areté · Private connection checks</title><style>body{max-width:680px;margin:55px auto;padding:24px;background:#f3f5f2;color:#263e3a;font:17px system-ui}h1{font:40px Georgia}label{display:block;margin:24px 0}input{display:block;width:95%;font:inherit;padding:12px;margin-top:10px}button{padding:13px 22px;background:#284e45;color:white;border:0;border-radius:7px;font:inherit}p{line-height:1.5}</style><h1>Private connection checks</h1><p>Checks the live payment connection without creating a payment. Email testing sends one clearly labeled sample receipt to the team inbox.</p><form id="stripe"><label>Live Stripe connection<input name="key" type="password" autocomplete="off" required></label><label>Live member coupon ID<input name="coupon" autocomplete="off" required></label><button>Check payment connection</button><p role="status"></p></form><hr><form id="email"><label>Live email connection<input name="key" type="password" autocomplete="off" required></label><button>Send one email connection test</button><p role="status"></p></form><script>for(const form of document.forms)form.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));for(const input of form.querySelectorAll('input[type=password]'))input.value='';const result=await fetch('/'+form.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const body=await result.json();form.querySelector('[role=status]').textContent=body.message;};</script></html>`;
createServer(async(req,res)=>{
const json=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
try{
if(req.headers.host!=='127.0.0.1:8879')return json(403,{message:'Local access only.'});
if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});return res.end(page);}
if(req.method!=='POST'||req.headers.origin!==origin)return json(403,{message:'Use the local check page.'});
let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>3000)return json(413,{message:'Request too large.'});}
const data=JSON.parse(raw);
if(req.url==='/stripe'){
if(!/^rk_live_/.test(data.key||'')||!data.coupon)return json(400,{message:'A restricted live connection and coupon are required.'});
const stripe=new Stripe(data.key,{timeout:15000,maxNetworkRetries:1});
const account=await stripe.accounts.retrieve(null);
if(account.id!=='acct_1SZwIEJtELSmNZj3')return json(409,{message:'This is not the approved Areté merchant.'});
const coupon=await stripe.coupons.retrieve(data.coupon);
if(!coupon.valid||coupon.percent_off!==10||coupon.duration!=='once')return json(409,{message:'The member discount does not match the approved 10% discount.'});
return json(200,{message:'Verified: approved live merchant connected; 10% member discount matches. No payment was created.'});
}
if(req.url==='/email'){
if(!/^re_[A-Za-z0-9_]{15,}$/.test(data.key||''))return json(400,{message:'An email connection is required.'});
const sample={reference:'PRE-LAUNCH CONNECTION TEST',name:'Areté team',email:'theteam@floatarete.com',fulfillment:'pickup',items:[{name:'Email connection test — no purchase',quantity:1,total:0}],subtotal:0,discount:0,shipping:0,tax:0,total:0};
const message=orderEmail(sample,'receipt');
const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+data.key,'Content-Type':'application/json','Idempotency-Key':'arete-live-connection-check-20261201'},body:JSON.stringify({from:'Areté <shop@orders.floatarete.com>',to:['theteam@floatarete.com'],reply_to:'theteam@floatarete.com',...message,subject:'TEST — '+message.subject}),signal:AbortSignal.timeout(15000)});
if(!result.ok)return json(503,{message:'Email connection check failed. No credentials were logged.'});
const receipt=await result.json();if(!receipt.id)throw Error('Missing email receipt');
return json(200,{message:'Email service accepted the pre-launch test for theteam@floatarete.com.',emailId:receipt.id});
}
return json(404,{message:'Not found.'});
}catch{return json(503,{message:'Connection check failed. No credentials were logged.'});}
}).listen(8879,'127.0.0.1',()=>console.log(origin+' (private prelaunch checks; no payment creation)'));
