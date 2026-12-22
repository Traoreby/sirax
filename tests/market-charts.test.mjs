import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const {outputFiles:[bundle]}=await build({stdin:{resolveDir:root,contents:`
  import { createElement } from 'react';
  import { renderToStaticMarkup } from 'react-dom/server';
  import { MarketPlots } from './src/web/components/companyMarketHistory';
  import { ValueChart } from './src/web/components/simulation/portfolio-ui';
  export const render=(lang, points, simulationUnit)=>renderToStaticMarkup(createElement(MarketPlots,{lang,points,simulationUnit}));
  export const renderPortfolio=(lang,points)=>renderToStaticMarkup(createElement(ValueChart,{lang,points}));
`},bundle:true,format:'cjs',platform:'node',packages:'external',write:false});
const module={exports:{}};
runInNewContext(bundle.text,{module,exports:module.exports,require:createRequire(import.meta.url)});
const {render,renderPortfolio}=module.exports;
const points=[
  {date:'2026-12-14',close:1000,volume:10},
  {date:'2026-12-15',close:1010,volume:25},
  {date:'2026-12-18',close:1020}
];
test('simulated charts fill only consecutive price segments and show only recorded volume',()=>{
  for (const lang of ['fr','en']) {
    const html=render(lang,points,'XOF');
    assert.equal((html.match(/<polyline /g)||[]).length,1);
    assert.equal((html.match(/<polygon /g)||[]).length,1);
    assert.equal((html.match(/class="market-history-bar"/g)||[]).length,2);
    assert.match(html,/class="chart-price-plot" viewBox="0 0 560 240"/);
    assert.match(html,/class="chart-volume-plot" viewBox="0 0 560 120"/);
    assert.match(html,/chart-selected-point/);
    assert.match(html,/type="range"/);
    assert.doesNotMatch(html,/NaN|Infinity/);
  }
});
test('Composite chart does not invent volume or join missing sessions',()=>{
  const html=render('fr',[{date:'2026-12-14',close:100},{date:'2026-12-18',close:102}],'points');
  assert.doesNotMatch(html,/chart-volume-plot|<polygon |<polyline /);
  assert.match(html,/Composite simulé/);
});
test('portfolio chart retains exact valuation totals and leaves gaps for incomplete sessions',()=>{
  const points=[
    {id:'a',at:'2026-12-14T15:00:00Z',total:'9007199254740993',complete_session:true},
    {id:'b',at:'2026-12-15T15:00:00Z',total:null,complete_session:false},
    {id:'c',at:'2026-12-16T15:00:00Z',total:'9007199254740995',complete_session:true}
  ];
  const html=renderPortfolio('en',points);
  assert.match(html,/9,007,199,254,740,995 XOF/);
  assert.doesNotMatch(html,/<polyline |<polygon |NaN|Infinity/);
  assert.match(html,/Incomplete session/);
  assert.doesNotMatch(renderPortfolio('en',points.slice(0,2)),/<svg/);
});
