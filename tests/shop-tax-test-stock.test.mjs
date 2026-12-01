import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareTaxTestStock} from '../netlify/lib/shop-tax-test-stock.mjs';
const ids=['e6f156c896ecae','6010d73402e122','29893012d0cb15','08020a959f011c'];
const catalog={products:ids.map(id=>({id,variants:[{id}]}))};
const env={SHOP_MODE:'test',CONTEXT:'deploy-preview',SHOP_ORIGIN:'https://deploy-preview-57--arete-float-wellness.netlify.app',SHOP_CHECKOUT_ENABLED:'1'};
test('approved tax samples never initialize outside the named sandbox preview',async()=>{
 for(const change of [{SHOP_MODE:'live'},{CONTEXT:'production'},{CONTEXT:'branch-deploy'},{SHOP_ORIGIN:'https://floatarete.com'},{SHOP_CHECKOUT_ENABLED:'0'}])await prepareTaxTestStock({get(){throw Error('must not access inventory');}},catalog,{...env,...change});
});
test('sample initialization preserves order deductions and runs once',async()=>{
 let data={schema:2,available:{other:4},boulevardOnHand:{other:5},reservations:{paid:{status:'paid',lines:[{variantId:ids[0],quantity:2}]},held:{status:'reserved',lines:[{variantId:ids[0],quantity:1}]}}};let version=1;let writes=0;
 const store={async get(){return structuredClone(data);},async getWithMetadata(){return {data:structuredClone(data),etag:String(version)};},async setJSON(key,value,options){assert.equal(options.onlyIfMatch,String(version));data=structuredClone(value);version++;writes++;return {modified:true,etag:String(version)};}};
 await prepareTaxTestStock(store,catalog,env);assert.equal(data.available[ids[0]],12);assert.equal(data.boulevardOnHand[ids[0]],16);assert.equal(data.available.other,4);assert.equal(data.reservations.paid.status,'paid');
 data.available[ids[0]]=11;await prepareTaxTestStock(store,catalog,env);assert.equal(data.available[ids[0]],11);assert.equal(writes,1);
});
