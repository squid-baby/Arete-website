import { timingSafeEqual, createHash } from 'node:crypto';
import { orderEmail } from './shop-emails.mjs';
const digest = value => createHash('sha256').update(value || '').digest();
const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
class OrderError extends Error {constructor(message,status=503){super(message);this.status=status;}}
export function orderTools({store, stripe, env, fetchImpl = fetch, now = Date.now}) {
  const read = key => store.getWithMetadata(key,{type:'json',consistency:'strong'});
  async function update(key, fn) {
    for(let attempt=0;attempt<8;attempt++){
      const entry=await read(key);const value=fn(entry?.data);
      const result=await store.setJSON(key,value,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
      if(result.modified)return value;
    }
    throw new OrderError('This order changed. Refresh and try again.',409);
  }
  async function send(order, kind, recipient) {
    if(env.SHOP_EMAIL_ENABLED !== '1' || !env.RESEND_API_KEY || !env.SHOP_EMAIL_FROM)throw new OrderError('Order email setup is incomplete.');
    if(!recipient)throw new OrderError('Customer email is missing.');
    if(!(env.SHOP_MODE === 'live' && env.CONTEXT === 'production' && env.SHOP_ORIGIN === 'https://floatarete.com') && (!env.SHOP_EMAIL_TEST_RECIPIENT || recipient !== env.SHOP_EMAIL_TEST_RECIPIENT))throw new OrderError('Preview emails can only go to the approved test inbox.');
    const key=`order-emails/${order.id}/${kind}`;
    let entry=await read(key);
    if(entry?.data.status==='sent')return entry.data;
    if(!entry){
      const message=orderEmail(order,kind);
      const payload={from:env.SHOP_EMAIL_FROM,to:[recipient],reply_to:env.SHOP_EMAIL_REPLY_TO || 'theteam@floatarete.com',...message};
      await store.setJSON(key,{status:'pending',createdAt:now(),payload},{onlyIfNew:true});entry=await read(key);
    }
    if(entry.data.status==='sent')return entry.data;
    if(now()-entry.data.createdAt>23*60*60*1000)throw new OrderError('This email needs a delivery check before retrying. Please contact the store administrator.');
    const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`arete-${order.id}-${kind}`},body:JSON.stringify(entry.data.payload),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new OrderError('Email could not be sent. Please retry.');
    const result=await response.json();if(!result.id)throw new OrderError('Email delivery could not be confirmed. Please retry.');
    return update(key, current=>({...current,status:'sent',providerId:result.id,sentAt:now()}));
  }
  async function details(session) {
    const customer=typeof session.customer==='string'?await stripe.customers.retrieve(session.customer):session.customer;
    const lines=await stripe.checkout.sessions.listLineItems(session.id,{limit:100});
    if(lines.has_more)throw new OrderError('This order needs an item-list review.');
    return {id:session.id,reference:session.id.slice(-8).toUpperCase(),createdAt:session.created,name:session.customer_details?.name || customer?.name || '',email:session.customer_details?.email || customer?.email || '',shippingName:customer?.shipping?.name || '',address:customer?.shipping?.address || null,fulfillment:session.metadata.fulfillment,total:session.amount_total,subtotal:session.amount_subtotal,discount:session.total_details?.amount_discount || 0,shipping:session.total_details?.amount_shipping || 0,tax:session.total_details?.amount_tax || 0,items:lines.data.map(x=>({name:x.description,quantity:x.quantity,total:x.amount_subtotal ?? x.amount_total})),status:'new'};
  }
  async function paid(session) {
    if(env.SHOP_ORDERS_ENABLED!=='1' || session.payment_status!=='paid' || session.metadata?.shop!=='arete-retail')return;
    const key=`orders/${session.id}`;let entry=await read(key);
    if(!entry){await store.setJSON(key,await details(session),{onlyIfNew:true});entry=await read(key);}
    if(env.SHOP_EMAIL_ENABLED!=='1')return;
    const order=entry.data;
    // Keep the two recipients independent so an owner alert failure cannot block a receipt.
    const sent=await Promise.allSettled([send(order,'owner',env.SHOP_ORDER_EMAIL || 'theteam@floatarete.com'),send(order,'receipt',order.email)]);
    if(sent.some(x=>x.status==='rejected'))throw new OrderError('An order email needs another delivery attempt.');
  }
  async function handle(request) {
    if(env.SHOP_ORDERS_ENABLED!=='1')return reply({error:'Order management is not enabled.'},503);
    if(!env.SHOP_ORDERS_KEY || env.SHOP_ORDERS_KEY.length<32 || !timingSafeEqual(digest(request.headers.get('authorization')),digest(`Bearer ${env.SHOP_ORDERS_KEY}`)))return reply({error:'Please sign in to view orders.'},401);
    try {
      const origin=request.headers.get('origin');if((origin && origin!==(env.SHOP_ORIGIN || 'https://floatarete.com')) || request.headers.get('sec-fetch-site')==='cross-site')throw new OrderError('Please use the private Orders page.',403);
      if(request.method==='GET'){
        const orders=[];
        for await(const page of store.list({prefix:'orders/',paginate:true})){
          if(orders.length+page.blobs.length>1000)throw new OrderError('Order history needs an archive before more orders can be shown.');
          orders.push(...await Promise.all(page.blobs.map(async x=>{
            const entry=await read(x.key);if(!entry)return null;
            const emails={};for(const kind of ['owner','receipt','ready','shipped']){const mail=await read(`order-emails/${entry.data.id}/${kind}`);if(mail)emails[kind]={status:mail.data.status,sentAt:mail.data.sentAt};}
            return {...entry.data,emails};
          })));
        }
        return reply({orders:orders.filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt),testEmailsAvailable:env.SHOP_MODE==='test' && ['deploy-preview','branch-deploy','dev'].includes(env.CONTEXT)});
      }
      if(request.method!=='POST')return reply({error:'Method not supported.'},405);
      if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Please refresh and try again.'},415);
      const raw=await request.text();if(raw.length>12000)return reply({error:'Request too large.'},413);
      let body;try{body=JSON.parse(raw);}catch{throw new OrderError('Invalid update.',400);}
      if(body?.action==='send-test-emails'){
        if(env.SHOP_MODE!=='test' || !['deploy-preview','branch-deploy','dev'].includes(env.CONTEXT) || env.SHOP_EMAIL_TEST_RECIPIENT!=='theteam@floatarete.com')throw new OrderError('Sample emails are available only in the isolated test shop.',403);
        if(!/^[a-f0-9]{32}$/.test(body.attemptId || ''))throw new OrderError('Please refresh before sending sample emails.',400);
        const sample={id:'cs_test_emailpreview'+body.attemptId,reference:'EMAIL TEST',name:'Sample customer',email:'theteam@floatarete.com',shippingName:'Sample customer',isSample:true,items:[{name:'Après Ski Cooling Eye Patches · 8-Pack',quantity:1,total:1399},{name:'Merry & Bright Eye Patches · 8-Pack',quantity:1,total:1499}],subtotal:2898,discount:290,shipping:0,tax:0,total:2608,fulfillment:'pickup'};
        for(const kind of ['owner','receipt','ready','shipped'])await send(kind==='shipped'?{...sample,fulfillment:'shipping',shipping:1000,total:3608,address:{line1:'123 Sample Street',city:'Carrboro',state:'NC',postal_code:'27510',country:'US'},carrier:'USPS',tracking:'SAMPLE940011123456789'}:sample,kind,'theteam@floatarete.com');
        return reply({accepted:4,recipient:'theteam@floatarete.com',sampleOnly:true});
      }
      if(!body || !/^cs_(?:test|live)_[A-Za-z0-9]+$/.test(body.id || ''))throw new OrderError('Order not found.',404);
      if(!['ready','collected','shipped'].includes(body.action))throw new OrderError('Choose a valid order update.',400);
      if(body.action==='shipped' && !/^[A-Za-z0-9 -]{5,100}$/.test(body.tracking || ''))throw new OrderError('Enter the tracking number.',400);
      if(body.carrier && (typeof body.carrier!=='string' || body.carrier.length>100))throw new OrderError('Enter a carrier name under 100 characters.',400);
      const key=`orders/${body.id}`;
      let order=await update(key,current=>{
        if(!current)throw new OrderError('Order not found.',404);
        if(current.fulfillment==='pickup'?body.action==='shipped':body.action!=='shipped')throw new OrderError('Choose an update for this delivery method.',400);
        if(current.pendingUpdate && current.pendingUpdate!==body.action)throw new OrderError('Finish the pending email update first.',409);
        if(current.status===body.action)return current;
        if(['shipped','collected'].includes(current.status))throw new OrderError('This order is already fulfilled.',409);
        if(body.action==='collected' && current.status!=='ready')throw new OrderError('Mark this order ready before collection.',409);
        if(current.pendingUpdate)return current;
        return {...current,pendingUpdate:body.action,tracking:body.tracking || '',carrier:body.carrier || ''};
      });
      if(order.status===body.action && !order.pendingUpdate)return reply({order});
      if(body.action!=='collected')await send(order,body.action,order.email);
      order=await update(key,current=>{
        if(current.pendingUpdate!==body.action)throw new OrderError('Order changed. Refresh to check its status.',409);
        return {...current,pendingUpdate:null,status:body.action,updatedAt:new Date(now()).toISOString()};
      });
      return reply({order});
    }catch(error){return reply({error:error instanceof OrderError?error.message:'Unable to complete the update. Please try again.'},error instanceof OrderError?error.status:503);}
  }
  return {paid,handle};
}
