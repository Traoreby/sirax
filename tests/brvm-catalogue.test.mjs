import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';

const built = await build({
  bundle: true, platform: 'node', format: 'esm', write: false,
  stdin: { resolveDir: process.cwd(), contents: `
    export { companyCatalogue } from './src/config/marketCompanies';
    export * from './src/core/marketSimulation';
    export { companyUrl } from './src/web/companyRoute';
  ` }
});
const { companyCatalogue, companyUrl, startSimulation, generateTick, reconcileSimulationUniverse } =
  await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const lot = JSON.parse(await readFile(new URL('../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json',import.meta.url)));

test('each published issuer has a localized route even when official quotes are absent', () => {
  const issuers = lot.records.map(issuer=>({...issuer,source:lot.source,observedOn:lot.observedOn}));
  const merged = companyCatalogue([{symbol:'SVOC',name:'Excluded',quote:{price:10}}],issuers);
  assert.equal(merged.length,48);
  assert.equal(new Set(merged.map(issuer=>issuer.symbol)).size,48);
  for (const issuer of merged) {
    assert.equal(issuer.quote,null);
    assert.match(companyUrl('fr',issuer.symbol,'#company-documents'),new RegExp('^/fr/.+\\?symbol='+issuer.symbol+'#company-documents$'));
    assert.match(companyUrl('en',issuer.symbol,'#company-quotes'),new RegExp('^/en/.+\\?symbol='+issuer.symbol+'#company-quotes$'));
  }
  const rows = companyCatalogue(['SNTS','SEMC','UNLC'].map(symbol => ({
    symbol,name:symbol,quote:{price:100,date:'2026-12-09'}
  })),issuers);
  assert.equal(rows.find(issuer=>issuer.symbol==='SNTS').quote.price,100);
  assert.equal(rows.find(issuer=>issuer.symbol==='UNLC').quote,null);
  assert.equal(rows.find(issuer=>issuer.symbol==='SEMC').quote,null);
});

test('the simulated basket changes version and retains prices through suspension and reactivation', () => {
  const dayOne = generateTick(startSimulation(['SNTS']),Date.parse('2026-12-09T09:00:00Z')).state;
  const expanded = reconcileSimulationUniverse(dayOne,['BICB','SNTS'],'catalogue tests');
  assert.equal(expanded.universeVersion,2);
  assert.equal(expanded.quotes[1],dayOne.quotes[0]);
  const dayTwo = generateTick(expanded,Date.parse('2026-12-10T09:00:00Z')).state;
  assert.equal(dayTwo.previousClose.SNTS, dayOne.quotes[0].price);
  const reduced = reconcileSimulationUniverse(dayTwo,['SNTS'],'catalogue tests');
  assert.equal(reduced.universeVersion,3);
  const resumed = reconcileSimulationUniverse(reduced,['BICB','SNTS'],'catalogue tests');
  assert.equal(resumed.quotes[0].price, dayTwo.quotes[0].price);
  assert.equal(resumed.universeVersion,4);
  assert.equal(reconcileSimulationUniverse(resumed,['BICB','SNTS'],'catalogue tests'),resumed);
});
