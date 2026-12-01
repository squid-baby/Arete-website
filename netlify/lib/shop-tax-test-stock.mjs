import {changeStock, inventoryDeductions, ONLINE_STOCK_BUFFER, variantIndex} from './shop-core.mjs';
const marker='taxVerificationSamples20261201';
export async function prepareTaxTestStock(store,catalog,env){
  if(env.SHOP_MODE!=='test'||env.CONTEXT!=='deploy-preview'||env.SHOP_ORIGIN!=='https://deploy-preview-57--arete-float-wellness.netlify.app'||env.SHOP_CHECKOUT_ENABLED!=='1')return;
  const snapshot=await store.get('inventory',{type:'json',consistency:'strong'});
  if(snapshot?.[marker])return;
  const ids=['e6f156c896ecae','6010d73402e122','29893012d0cb15','08020a959f011c'];
  const known=variantIndex(catalog);
  if(ids.some(id=>!known.has(id)))throw new Error('Tax sample catalogue mismatch');
  await changeStock(store,catalog,stock=>{
    if(stock[marker])return;
    const deductions=inventoryDeductions(stock);
    stock.boulevardOnHand||={};
    for(const id of ids){
      stock.available[id]=12;
      stock.boulevardOnHand[id]=12+ONLINE_STOCK_BUFFER+(deductions.held[id]||0)+(deductions.paidNotRecorded[id]||0);
    }
    stock[marker]={sampleOnly:true,variants:ids};
  });
}
