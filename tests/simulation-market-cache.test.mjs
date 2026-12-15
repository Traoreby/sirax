import assert from 'node:assert/strict';
import test from 'node:test';
import {clearMarketCache, marketCacheMaxAge, readMarketCache, saveMarketSelection, takeMarketSelection, writeMarketCache}
  from '../src/web/simulationMarketCache.ts';

test('simulated market storage is scoped, bounded and cleared with the account', t => {
  const records = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:key=>records.get(key) ?? null, setItem:(key,value)=>records.set(key,value), removeItem:key=>records.delete(key)
  }});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,'sessionStorage',previous);
    else delete globalThis.sessionStorage;
  });
  const data = {kind:'simulation',equities:[{symbol:'SNTS',close:4500}],history:[{close:4400}],compositeHistory:[{close:100}]};
  writeMarketCache('a',{data,receivedAt:Date.now()});
  assert.deepEqual(readMarketCache('a')?.data,{...data,history:[],compositeHistory:[]});
  assert.equal(readMarketCache('b'),undefined);
  saveMarketSelection('a','q=SNTS');
  assert.equal(takeMarketSelection('b'),'');
  saveMarketSelection('a','q=SNTS');
  assert.equal(takeMarketSelection('a'),'q=SNTS');
  writeMarketCache('a',{data,receivedAt:Date.now()-marketCacheMaxAge});
  assert.equal(readMarketCache('a'),undefined);
  writeMarketCache('a',{data,receivedAt:Date.now()});
  saveMarketSelection('a','q=SNTS');
  clearMarketCache();
  assert.equal(records.size,0);
});
