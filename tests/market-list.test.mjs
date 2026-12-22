import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const {outputFiles:[bundle]} = await build({
  stdin:{resolveDir:root,contents:`
    import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { SimulationMarket } from './src/web/components/simulation/market';
    import { SimulationCatalogue, trainingDirectory } from './src/web/components/simulation/catalogue';
    export const render = (lang,checking,failed) => renderToStaticMarkup(createElement(SimulationCatalogue,{
      lang, checking, failed, loading:checking, ordersEnabled:true, onOrder:()=>{}, scope:'local-test',
      companyPath:lang==='fr'?'/fr/portefeuille/marche-simule/societe/':'/en/portfolio/simulated-market/company/',
      routeSearch:'?q=SNTS', issuers:trainingDirectory,
      equities:[{symbol:'SNTS',name:'Sonatel',close:6500,change:100,changePercent:1.5,volume:1000,liquidity:50,tradable:true}]
    }));
    export const detail = (lang,symbol) => renderToStaticMarkup(createElement(SimulationMarket,{
      lang, symbol, rootPath:'/market/', otherPath:'/market/', embedded:true, orderScope:'test',
      portfolioEnabled:false, transport:()=>{throw Error('Unexpected request during render')}, snapshots:new Map([[symbol,{receivedAt:Date.now(),data:{
        catalogue:trainingDirectory, open:true, paused:false, now:'2026-12-22T12:00:00Z',
        quotesAt:'2026-12-22T12:00:00Z', historyThrough:'2026-12-21',
        equities:symbol==='SNTS' ? [{symbol,name:'Sonatel',date:'2026-12-22',open:6500,high:6600,low:6400,close:6500,
          change:0,changePercent:0,volume:1000,liquidity:50,tradable:true}] : []
      }}]])
    }));
    export const suspended = () => renderToStaticMarkup(createElement(SimulationCatalogue,{
      lang:'fr', checking:false, failed:false, loading:false, ordersEnabled:true, onOrder:()=>{}, scope:'local-test',
      companyPath:'/fr/portefeuille/marche-simule/societe/',routeSearch:'?q=SICC',issuers:trainingDirectory,
      equities:[{symbol:'SICC',name:'SICOR',close:1000,change:0,changePercent:0,volume:0,liquidity:0,tradable:true}]
    }));
  `},bundle:true,format:'cjs',platform:'node',packages:'external',write:false
});
const module = {exports:{}};
runInNewContext(bundle.text,{module,exports:module.exports,require:createRequire(import.meta.url),URLSearchParams});
const {render,suspended,detail}=module.exports;
test('single responsive list gives eligible instruments direct bilingual buy and sell buttons without navigation',()=>{
  for(const lang of ['fr','en']){
    const html=render(lang,false,false);
    assert.equal((html.match(/class="sirax-market-row"/g)||[]).length,1);
    assert.match(html,/class="sirax-market-buy" aria-haspopup="dialog"/);
    assert.match(html,/class="sirax-market-sell" aria-haspopup="dialog"/);
    assert.doesNotMatch(html,/side=buy|side=sell/);
    assert.match(html,lang==='fr'?/Favoris/:/Favorites/);
    assert.match(html,/data-direction="up"/);
  }
});
test('loading, failed and suspended quotes do not offer executable order shortcuts',()=>{
  for(const html of [render('fr',true,false),render('fr',false,true),suspended()]){
    assert.doesNotMatch(html,/sirax-market-buy|sirax-market-sell/);
  }
  assert.match(suspended(),/Suspendu/);
});

test('instrument details expose session data and direct order buttons without corporate tabs',()=>{
  for(const lang of ['fr','en']){
    const html=detail(lang,'SNTS');
    assert.match(html,/sim-session-details/);
    assert.match(html,/sirax-market-buy/);
    assert.match(html,/sirax-market-sell/);
    assert.doesNotMatch(html,/company-overview|company-financials|company-documents|Rubriques de la société|Company sections/);
    assert.doesNotMatch(detail(lang,'SICC'),/aria-controls="simulation-ticket"/);
  }
});
