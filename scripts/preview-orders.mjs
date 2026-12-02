// Generates a safe sample preview from the same templates sent by the server.
import {mkdir,writeFile,copyFile} from 'node:fs/promises';
import {orderEmail} from '../netlify/lib/shop-emails.mjs';
const directory='/tmp/arete-orders-preview';
await mkdir(directory,{recursive:true});
for(const file of ['orders.html','orders.js'])await copyFile(new URL('../'+file,import.meta.url),directory+'/'+file);
const base={id:'cs_test_preview',reference:'PREVIEW1',name:'Sample customer',shippingName:'Sample customer',email:'theteam@floatarete.com',items:[{name:'Après Ski Cooling Eye Patches · 8-Pack',quantity:1,total:1399},{name:'Merry & Bright Eye Patches · 8-Pack',quantity:1,total:1499}],subtotal:2898,discount:290,shipping:0,tax:0,total:2608,fulfillment:'pickup'};
const previews=[['owner',base],['receipt',base],['ready',base],['shipped',{...base,reference:'PREVIEW2',fulfillment:'shipping',shipping:1000,total:3608,address:{line1:'123 Sample Street',city:'Carrboro',state:'NC',postal_code:'27510',country:'US'},carrier:'USPS',tracking:'SAMPLE940011123456789'}]];
let links='';
for(const [kind,order]of previews){const message=orderEmail(order,kind);await writeFile(directory+`/email-${kind}.html`,message.html);links+=`<section><h2>${{owner:'Your new-order notification',receipt:'Customer receipt',ready:'Ready for pickup',shipped:'Shipping confirmation'}[kind]}</h2><p><b>Subject:</b> ${message.subject}</p><p><b>Replies:</b> theteam@floatarete.com</p><iframe title="${kind} email" src="email-${kind}.html" style="width:100%;height:1000px;border:1px solid #d7dfd7;border-radius:8px"></iframe></section>`;}
await writeFile(directory+'/order-email-preview.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Areté · Order emails</title><style>body{font:16px system-ui;color:#263e3a;background:#f3f5f2;margin:0}main{max-width:900px;margin:40px auto;padding:24px}h1{font:44px Georgia}section{margin:36px 0}a{color:#284e45}</style><main><a href="orders.html?preview=1">Back to sample orders</a><h1>A little care, in every update.</h1><p>Sample emails for review. These are the actual email templates, shown with example orders. No emails are sent from this preview.</p>${links}</main></html>`);
console.log('Orders preview: http://127.0.0.1:8877/orders.html?preview=1');
