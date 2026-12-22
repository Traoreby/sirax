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
    import { SimulationHoldings } from './src/web/components/simulation/portfolio-ui';
    export const render = (lang,data) => renderToStaticMarkup(createElement(SimulationHoldings,{lang,data}));
  `},bundle:true,format:'cjs',platform:'node',packages:'external',write:false
});
const module = {exports:{}};
runInNewContext(bundle.text,{module,exports:module.exports,require:createRequire(import.meta.url)});
const {render} = module.exports;
const cashOnly = {cash:'100000',initial:'100000',deposits:'0',reserved:'20000',available:'80000',realized:'0',
  securities:'0',total:'100000',latent:'0',returnPercent:null,returnAsOf:null,asOf:'2026-12-18T15:00:00Z',marks:[],points:[],journal:[]};
const mark = {symbol:'SNTS',quantity:'2',cost:'12000',pru:'6000.00',quoteAt:'2026-12-18T14:55:00Z',price:'6500',value:'13000',latent:'1000'};
const normalize = html => html.replace(/[\u202f\u00a0]/g,' ');

test('cash-only portfolios show actual total and available cash separately, with an empty state',()=>{
  for(const lang of ['fr','en']){
    const html=normalize(render(lang,cashOnly));
    assert.match(html,/portfolio-value-amount">100[ ,]000 XOF/);
    assert.match(html,/80[ ,]000 XOF/);
    assert.match(html,/20[ ,]000 XOF/);
    assert.match(html,lang==='fr'?/Aucun titre détenu/:/No holdings yet/);
    assert.doesNotMatch(html,/portfolio-holding-list/);
  }
});
test('positions show values and gains from server, with a single total and distinct signed P&L',()=>{
  const losing={...mark,symbol:'BICC',quantity:'1',cost:'14000',pru:'14000',price:'13000',value:'13000',latent:'-1000'};
  const html=normalize(render('en',{...cashOnly,total:'126000',securities:'26000',realized:'200',latent:'0',returnPercent:'1.25',marks:[mark,losing]}));
  assert.match(html,/portfolio-value-amount">126,000 XOF/);
  assert.match(html,/\+200 XOF/);
  assert.match(html,/\+1,000 XOF/);
  assert.match(html,/-1,000 XOF/);
  assert.match(html,/1\.25 %/);
  assert.match(html,/symbol=SNTS/);
  assert.match(html,/symbol=BICC/);
  assert.equal((html.match(/class="portfolio-holding"/g)||[]).length,2);
});
test('missing quote prevents total and global gain from being labelled as available',()=>{
  const html=render('fr',{...cashOnly,total:null,securities:null,latent:null,marks:[{...mark,price:null,quoteAt:null,value:null,latent:null}]});
  assert.match(html,/portfolio-value-amount">Indisponible/);
  assert.match(html,/Valorisation totale indisponible/);
  assert.match(html,/SNTS/);
  assert.doesNotMatch(html,/portfolio-value-amount">100/);
});
