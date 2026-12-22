import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const { outputFiles } = await build({
  stdin: {
    resolveDir: root,
    contents: `
      export * from './src/core/transfer';
      export * from './src/core/inquiry';
      export * from './src/core/services';
      export * from './src/config/contactChannels';
      export * from './src/config/corridors';
      export * from './src/config/transferGeography';
      export * from './src/web/authCallback';
      export * from './src/web/otpRetry';
      export * from './src/web/accountFlow';
      export * from './src/core/wallet';
      export * from './src/core/walletPositions';
      export * from './src/web/portfolioRoute';
      export * from './src/core/password';
      export * from './src/core/accountProfile';
      export * from './src/core/market';
      export * from './src/core/marketHistory';
      export * from './src/config/marketHistory';
      export * from './src/core/companyFinancials';
      export * from './src/core/companyDocuments';
      export * from './src/config/companyDocuments';
      export * from './src/config/companyFinancials';
      export * from './src/config/companyIssuerDetails';
      export * from './src/config/issuerFinancialSummary';
      export * from './src/config/marketCompanies';
      export * from './src/web/companyRoute';
    `
  },
  bundle: true, format: 'esm', platform: 'node', write: false
});
const { approvedContactLinks, authRedirectTo, recoveryLinkAccessToken, readAuthCallbackError, parseRetryAfter, readAccountFlow, accountPath, countriesByZone, createPreviewServices, emptyDraft, estimate, findTariff, validateNewPassword,
  tariffCorridors, transferCountries, transferCurrencies, transferZone, updateDraft, validateInquiry, validateTransfer, walletAmount,
  filterMarketEquities, marketMovers, companyProfile, companyCatalogue, companyLoginPath, companyUrl, companyFinancialData, financialMetrics,
  approvedMarketHistory, prepareMarketHistory, historyWindow, historyStatistics,
  companyDocuments, documentCategories, verifiedCompanyDocuments, emptyDocumentFilters, filterCompanyDocuments,
  companyArchive, companyIssuerDetails, issuerFinancialSummary,
  listedEquityValuation, portfolioCategories, portfolioCategory, portfolioCategoryHash, walletReport, activeWalletHash, walletNetContributions, normalizeFullName } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const choice = { from: 'SN', to: 'IN', send: 'XOF', receive: 'INR', amount: 101 };
const record = { ...choice, approved: true, rate: 0.005, fee: 1.5, commission: 0.5 };

test('every non-Sonatel issuer has a verified archive, with financial figures tied to the original publication', async () => {
  const fixture = JSON.parse(await readFile(new URL('../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json', import.meta.url), 'utf8'));
  const issuers = fixture.records.filter(issuer => issuer.symbol !== 'SNTS');
  assert.equal(issuers.length, 47);
  assert.equal(new Set(issuers.map(issuer => companyArchive(issuer.symbol))).size, 47);
  for (const record of issuers) {
    const issuer = {...record, id:record.symbol, aliases:record.aliases ?? [], source:fixture.source, observedOn:fixture.observedOn};
    const enriched = companyIssuerDetails(issuer);
    assert.match(enriched.archive, /^https:\/\/www\.brvm\.org\/fr\/rapports-societe-cotes\//);
    assert.equal(enriched.issuer.status, record.status);
    assert.equal(enriched.issuer.symbol, record.symbol);
    const summary = issuerFinancialSummary(record.symbol);
    if (summary) {
      assert.ok(companyDocuments(record.symbol).some(document => document.status === 'available' && document.fileUrl === summary.source));
      assert.ok(Object.values(summary.values).every(Number.isFinite));
    }
  }
  assert.equal(issuerFinancialSummary('BICC').values.bankingIncome, 21214);
  assert.equal(issuerFinancialSummary('BICC').values.revenue, undefined);
  assert.equal(issuerFinancialSummary('CABC').values.netIncome, -221.7);
  assert.equal(issuerFinancialSummary('UNKNOWN'), undefined);
  assert.equal(companyArchive('__proto__'), undefined);
  assert.equal(companyDocuments('SICC').length, 1);
});

test('all 47 issuer quote pages render without corporate sections in both languages', async () => {
  const fixture = JSON.parse(await readFile(new URL('../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json', import.meta.url), 'utf8'));
  const { outputFiles: [bundle] } = await build({stdin:{resolveDir:root, contents:`
    import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { CompanySections } from './src/web/components/companyPage';
    export const render = (lang, issuer) => renderToStaticMarkup(createElement(CompanySections, {lang, profile:issuer}));
  `}, bundle:true, format:'cjs', platform:'node', packages:'external', write:false});
  const module = {exports:{}};
  runInNewContext(bundle.text, {module, exports:module.exports, require:createRequire(import.meta.url)});
  for (const record of fixture.records.filter(issuer => issuer.symbol !== 'SNTS')) {
    const issuer = {...record, id:record.symbol, aliases:record.aliases ?? [], source:fixture.source, observedOn:fixture.observedOn};
    for (const lang of ['fr','en']) {
      const html = module.exports.render(lang, issuer);
      assert.ok(html.includes(lang === 'fr' ? 'Cotation officielle' : 'Official quote'));
      assert.doesNotMatch(html,/company-overview|company-financials|company-documents/);
      if (record.status === 'suspended') assert.doesNotMatch(html,/symbol=/);
      else assert.ok(html.includes('symbol=' + record.symbol));
    }
  }
});

test('signup name validation trims the edges and accepts composed and international names', () => {
  assert.equal(normalizeFullName('  Aïssata N’Diaye-Diop  '), 'Aïssata N’Diaye-Diop');
  assert.equal(normalizeFullName(' 李小龙 '), '李小龙');
  assert.equal(normalizeFullName('  \u00a0 '), null);
  assert.equal(normalizeFullName('  123 --  '), null);
});

test('order history and cash statement are distinct and retired routes resolve safely', () => {
  assert.equal(walletReport('#history'), 'orders');
  assert.equal(activeWalletHash('#history'), '#history');
  assert.equal(walletReport('#performance'), undefined);
  assert.equal(activeWalletHash('#performance'), '#positions');
  assert.equal(activeWalletHash('#discover'), '#dashboard');
  assert.equal(walletReport('#cash-movements'), 'cash');
  assert.equal(walletReport('#positions'), undefined);
});

test('net contributions use the initial and cumulative funding totals independently of cash and pagination', () => {
  assert.equal(walletNetContributions({ initialCapital: '100000', deposits: '0' }), '100000');
  assert.equal(walletNetContributions({ initialCapital: '100000', deposits: '25000', balance: '95000' }), '125000');
  assert.equal(walletNetContributions({ initialCapital: '100000', deposits: '9007199254740993' }), '9007199254840993');
});

test('the five portfolio categories have distinct, stable fragments', () => {
  assert.equal(portfolioCategories.length, 5);
  assert.equal(new Set(portfolioCategories.map(portfolioCategoryHash)).size, 5);
  for (const category of portfolioCategories) assert.equal(portfolioCategory(portfolioCategoryHash(category)), category);
  assert.equal(portfolioCategory('#positions/not-a-category'), undefined);
});

test('portfolio metrics use the remaining cost, exact XOF arithmetic and two-decimal returns', () => {
  const first = { symbol: 'TEST', name: 'Fixture', quantity: '4', remainingCostXof: '401', close: { amountXof: '120', date: '2026-12-04' } };
  const before = listedEquityValuation([first]);
  assert.equal(before.positions[0].averageCost, 100n);
  assert.equal(before.value, 480n);
  assert.equal(before.cost, 401n);
  assert.equal(before.gain, 79n);
  assert.equal(before.changeBasisPoints, 1970n);
  // The ledger snapshot supplies the remaining quantity and cost after a sale.
  const after = listedEquityValuation([{ ...first, quantity: '2', remainingCostXof: '201', close: { ...first.close, amountXof: '80' } }]);
  assert.equal(after.positions[0].averageCost, 101n);
  assert.equal(after.value, 160n);
  assert.equal(after.gain, -41n);
  assert.equal(after.changeBasisPoints, -2040n);
  const large = listedEquityValuation([{ ...first, quantity: '9007199254740993', remainingCostXof: '1080863910568919160' }]);
  assert.equal(large.gain, 0n);
  assert.equal(large.changeBasisPoints, 0n);
});

test('valuation never labels priced positions as the total when a close is missing', () => {
  const missing = { symbol: 'FIRST', name: 'Fixture', quantity: '3', remainingCostXof: '300', close: null };
  const priced = { ...missing, symbol: 'SECOND', close: { amountXof: '150', date: '2026-12-04' } };
  const summary = listedEquityValuation([missing, priced]);
  assert.equal(summary.positions[0].value, null);
  assert.equal(summary.positions[1].value, 450n);
  assert.equal(summary.cost, 600n);
  assert.equal(summary.value, null);
  assert.equal(summary.gain, null);
  assert.equal(summary.changeBasisPoints, null);
  assert.deepEqual(listedEquityValuation([]), { positions: [], cost: 0n, value: 0n, gain: 0n, changeBasisPoints: null });
});

test('the Sonatel library has 14 unique original documents across all categories', () => {
  const documents = companyDocuments('SNTS');
  assert.equal(documents.length, 14);
  assert.deepEqual([...new Set(documents.map(document => document.category))].sort(), [...documentCategories].sort());
  assert.equal(new Set(documents.map(document => document.fileUrl)).size, 14);
  assert.equal(documents[0].publishedAt, '2026-10-29');
  assert.equal(documents[0].period, 'nineMonths');
  assert.deepEqual(companyDocuments('UNKNOWN'), []);
  assert.deepEqual(verifiedCompanyDocuments([
    documents[0], { ...documents[0], id: 'duplicate', fileUrl: `${documents[0].fileUrl}#page=1` },
    { ...documents[0], id: 'untrusted', sourceUrl: 'https://brvm.org.example.test/report.pdf' }
  ], 'SNTS'), [documents[0]]);
});

test('document search combines accent-insensitive keywords with publication-year and reference filters', () => {
  const documents = companyDocuments('SNTS');
  const base = { ...emptyDocumentFilters, query: 'etats financiers 2025', category: 'financial', publicationYear: '2026', reference: '2025:year', type: 'statements' };
  assert.deepEqual(filterCompanyDocuments(documents, base, () => '').map(document => document.id), ['statements-2025']);
  assert.deepEqual(filterCompanyDocuments(documents, { ...base, publicationYear: '2025' }, () => ''), []);
});

test('market history adjusts SNTS prices once while preserving published prices and volumes', () => {
  const source = { name: 'Test fixture', url: 'https://example.test', permissionReference: 'fixture' };
  const quotes = [{ date: '2026-10-26', close: 43, volume: 10 }, { date: '2026-10-23', close: 420, high: 430, low: 410, volume: 4 }];
  const split = { date: '2026-10-26', ratio: 10 };
  const history = { symbol: 'SNTS', source, priceBasis: 'raw', quotes };
  const points = prepareMarketHistory(history, [split]);
  assert.deepEqual(points.map(point => point.close), [42, 43]);
  assert.deepEqual([points[0].high, points[0].low, points[0].publishedClose, points[0].volume], [43, 41, 420, 4]);
  assert.equal(prepareMarketHistory({ ...history, priceBasis: 'split-adjusted' }, [split])[0].close, 420);
  assert.equal(prepareMarketHistory({ ...history, quotes: [quotes[1]] }, [split])[0].close, 420);
  assert.deepEqual(prepareMarketHistory({ ...history, source: { ...source, permissionReference: '' } }, [split]), []);
  assert.deepEqual(prepareMarketHistory({ ...history, quotes: [quotes[0], quotes[0]] }, [split]), []);
  assert.equal(approvedMarketHistory('SNTS'), undefined);
});

test('history windows clamp calendar boundaries and statistics require verified coverage', () => {
  const points = [
    { date: '2025-03-31', close: 80, high: 88, low: 75, volume: 40 },
    { date: '2025-12-31', close: 100, high: 115, low: 94, volume: 120 },
    { date: '2026-02-27', close: 110, high: 125, low: 98, volume: 60 },
    { date: '2026-03-02', close: 114, high: 120, low: 105, volume: 140 },
    { date: '2026-03-31', close: 121, high: 135, low: 112, volume: 80 }
  ];
  assert.deepEqual(historyWindow(points, '1m').map(point => point.date), ['2026-03-02', '2026-03-31']);
  assert.equal(historyStatistics(points, '2025-03-31')[0], 0.1);
  assert.deepEqual(historyStatistics(points, '2025-03-31').slice(4), [135, 94, 100]);
  assert.deepEqual(historyStatistics(points), Array(7).fill(undefined));
  assert.equal(historyStatistics(points.map(point => ({ ...point, high: undefined })), '2025-03-31')[4], undefined);
});

test('financial data is issuer-specific and keeps annual, interim and dividend periods distinct', () => {
  assert.equal(companyFinancialData('UNKNOWN'), undefined);
  assert.equal(companyFinancialData('__proto__'), undefined);
  const data = companyFinancialData('SNTS');
  assert.deepEqual(data.annual.map(year => year.year), [2023, 2024, 2025]);
  assert.deepEqual(data.interim.map(period => period.kind), ['q1', 'h1', 'nineMonths']);
  assert.equal(data.dividends.at(-1).net, 1740);
  assert.equal(data.dividends.at(-1).status, 'paymentNotice');
});

test('financial ratios require valid denominators and consecutive opening balances', () => {
  const data = companyFinancialData('SNTS');
  const latest = data.annual.at(-1);
  const metrics = financialMetrics(latest, data.annual.at(-2));
  assert.equal(metrics.beforeTax, 648986);
  assert.equal(metrics.debt, 402686);
  assert.equal(metrics.netDebt, -133419);
  assert.equal(metrics.roe, 413588 / ((1399263 + 1274638) / 2));
  assert.equal(metrics.roa, 413588 / ((3270175 + 3105287) / 2));
  assert.equal(metrics.liquidity, 1644154 / 1567737);
  const incomplete = financialMetrics({ ...latest, revenue: 0, currentLiabilities: undefined }, data.annual[0]);
  assert.equal(incomplete.netMargin, undefined);
  assert.equal(incomplete.roe, undefined);
  assert.equal(incomplete.liquidity, undefined);
});

test('validates initial capital and contributions as exact whole XOF strings', () => {
  assert.equal(walletAmount('99999', true), null);
  assert.equal(walletAmount('100000', true), '100000');
  assert.equal(walletAmount('0001'), '1');
  assert.equal(walletAmount('9007199254740993', true), '9007199254740993');
  for (const invalid of ['0', '-1', '1.5', '1e5', '', 100000]) assert.equal(walletAmount(invalid), null);
});

test('signup and password recovery callbacks use the existing deployed routes for each language', () => {
  const origin = 'https://sirax-psi.vercel.app';
  assert.equal(authRedirectTo('fr', true), origin + '/fr/inscription/');
  assert.equal(authRedirectTo('fr', false), origin + '/fr/connexion/');
  assert.equal(authRedirectTo('en', true), origin + '/en/sign-up/');
  assert.equal(authRedirectTo('en', false), origin + '/en/sign-in/');
});

test('handles expired or consumed e-mail links and leaves successful callbacks to Supabase', () => {
  const address = authRedirectTo('fr', false);
  assert.deepEqual(readAuthCallbackError(address + '#error=access_denied&error_code=otp_expired&error_description=technical'), {
    reason: 'expiredAuthLink', cleanPath: '/fr/connexion/'
  });
  assert.deepEqual(readAuthCallbackError(address + '?lang=fr&error=access_denied&error_code=bad_oauth_state#transfer-draft'), {
    reason: 'invalidAuthLink', cleanPath: '/fr/connexion/?lang=fr#transfer-draft'
  });
  assert.equal(readAuthCallbackError(address + '#access_token=fixture&refresh_token=fixture&type=signup'), null);
  assert.equal(readAuthCallbackError(address + '?code=fixture'), null);
});

test('only considers complete recovery callbacks without errors for the reset form', () => {
  const tokens = '&access_token=fixture&refresh_token=fixture';
  assert.equal(recoveryLinkAccessToken('#type=recovery' + tokens), 'fixture');
  for (const fragment of ['#type=signup' + tokens, '#type=magiclink' + tokens, '#type=recovery&access_token=fixture',
    '#type=recovery' + tokens + '&error_code=otp_expired']) assert.equal(recoveryLinkAccessToken(fragment), null);
});

test('validates 12 characters, confirmation and bcrypt byte limits for new passwords', () => {
  assert.equal(validateNewPassword('abcdefghijk', 'abcdefghijk'), 'passwordTooShort');
  assert.equal(validateNewPassword(' '.repeat(12), ' '.repeat(12)), 'passwordTooShort');
  assert.equal(validateNewPassword('abcdefghijkl', 'abcdefghijkL'), 'passwordMismatch');
  assert.equal(validateNewPassword(' abcdefghijk', ' abcdefghijk'), null);
  assert.equal(validateNewPassword('🔒'.repeat(18), '🔒'.repeat(18)), null);
  assert.equal(validateNewPassword('🔒'.repeat(19), '🔒'.repeat(19)), 'passwordTooLong');
});

test('takes a retry delay only from a valid Retry-After header', () => {
  const now = Date.parse('Fri, 04 Dec 2026 10:00:00 GMT');
  assert.equal(parseRetryAfter('30', now), 30_000);
  assert.equal(parseRetryAfter('0', now), 0);
  assert.equal(parseRetryAfter('Fri, 04 Dec 2026 10:00:45 GMT', now), 45_000);
  assert.equal(parseRetryAfter('Fri, 04 Dec 2026 09:59:00 GMT', now), undefined);
  assert.equal(parseRetryAfter('2.5', now), undefined);
  assert.equal(parseRetryAfter(null, now), undefined);
});

test('account forms render a localized link to the alternate page below the form', async () => {
  const { outputFiles: [bundle] } = await build({
    stdin: {
      resolveDir: root,
      contents: `
        import { createElement } from 'react';
        import { renderToStaticMarkup } from 'react-dom/server';
        import { PasswordAuth } from './src/web/components/passwordAuth';
        import { TotpVerification, WalletAccountSecurity } from './src/web/components/accountSecurity';
        import { WalletLayout } from './src/web/components/walletLayout';
        export const render = (lang, mode, flow = 'wallet') => renderToStaticMarkup(
          createElement(PasswordAuth, { lang, mode, flow, account: {}, onVerified() {} })
        );
        export const security = (lang) => [
          renderToStaticMarkup(createElement(WalletLayout, { lang, walletHash: '#security', sessionReady: true },
            createElement(WalletAccountSecurity, { lang }))),
          renderToStaticMarkup(createElement(TotpVerification, { lang, factors: [{ id: 'test-factor' }] }))
        ];
      `
    },
    bundle: true, format: 'cjs', platform: 'node', packages: 'external', write: false
  });
  const module = { exports: {} };
  runInNewContext(bundle.text, { module, exports: module.exports, require: createRequire(import.meta.url) });

  const cases = [
    ['fr', true, 'Vous avez déjà un compte ?', 'Se connecter', '/fr/connexion/'],
    ['fr', false, 'Vous n&#x27;avez pas encore de compte ?', 'Créer un compte', '/fr/inscription/'],
    ['en', true, 'Already have an account?', 'Sign in', '/en/sign-in/'],
    ['en', false, 'Don’t have an account yet?', 'Create an account', '/en/sign-up/']
  ];
  for (const [lang, register, prompt, label, href] of cases) {
    const html = module.exports.render(lang, register ? 'register' : 'login');
    const formEnd = html.indexOf('</form>');
    assert.match(html.slice(0, formEnd), /<button[^>]+type="submit"/);
    assert.equal(html.includes(lang === 'fr' ? 'qu’à un seul compte' : 'linked to one account'), register);
    const navigation = html.slice(formEnd);
    assert.ok(navigation.includes(prompt), navigation);
    assert.ok(navigation.includes(`href="${href}">${label}`), navigation);
    assert.match(html, register ? /autoComplete="new-password"/ : /autoComplete="current-password"/i);
    assert.equal(html.includes('name="confirmation"'), register);
    const controls = [...html.matchAll(/<button[^>]*class="password-eye"[^>]*aria-controls="([^"]+)"[^>]*aria-label="([^"]+)"[^>]*>/g)];
    assert.equal(controls.length, register ? 2 : 1);
    assert.equal(new Set(controls.map(control => control[1])).size, controls.length);
    for (const [, id, label] of controls) {
      assert.ok(html.includes(`id="${id}"`));
      assert.match(label, lang === 'fr' ? /^Afficher / : /^Show /);
    }
    assert.equal(html.includes('mode=forgot'), !register);
    assert.equal(html.includes('mode=resend'), register);
    const fieldNames = [...html.matchAll(/<input[^>]+name="([^"]+)"/g)].map(([, name]) => name);
    assert.deepEqual(fieldNames, register ? ['fullName', 'email', 'password', 'confirmation'] : ['email', 'password']);
    assert.doesNotMatch(html, /one-time-code/);
  }
  const transfer = module.exports.render('en', 'login', 'transfer');
  assert.match(transfer, /\/en\/sign-in\/\?flow=transfer&amp;mode=forgot/);
  const market = module.exports.render('fr', 'login', 'market');
  assert.match(market, /\/fr\/connexion\/\?flow=market&amp;mode=forgot/);
  const reset = module.exports.render('fr', 'reset');
  assert.match(reset, /name="confirmation"/);
  assert.doesNotMatch(reset, /name="email"/);
  const forgot = module.exports.render('en', 'forgot');
  assert.match(forgot, /name="email"/);
  assert.doesNotMatch(forgot, /name="password"/);
  for (const [lang, title, verify] of [['fr', 'Sécurité du compte', 'Vérifier le code'], ['en', 'Account security', 'Verify code']]) {
    const [page, challenge] = module.exports.security(lang);
    assert.ok(page.includes(`<h1 id="wallet-security-heading" tabindex="-1">${title}</h1>`));
    assert.match(page, /href="#security" aria-current="location"/);
    assert.match(challenge, /autocomplete="one-time-code"/i);
    assert.ok(challenge.includes(verify));
  }
});

const tariffCases = [
  [choice, 'uemoa', 'asia', 150, 200],
  [{ from: 'FR', to: 'IN', send: 'EUR', receive: 'INR', amount: 100 }, 'restOfWorld', 'asia', 300, undefined],
  [{ from: 'IN', to: 'SN', send: 'INR', receive: 'XOF', amount: 100 }, 'asia', 'uemoa', 400, 500],
  [{ from: 'CN', to: 'NG', send: 'CNY', receive: 'NGN', amount: 100 }, 'asia', 'restOfWorld', 600, undefined]
];

test('classifies countries by geographic zone and limits UEMOA to its eight members', () => {
  assert.deepEqual(countriesByZone.uemoa, ['BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG']);
  assert.equal(transferCountries.length, 249);
  assert.equal(new Set(Object.values(countriesByZone).flat()).size, 249);
  for (const code of countriesByZone.uemoa) assert.equal(transferZone(code), 'uemoa');
  for (const code of ['CN', 'IN', 'ID', 'JP', 'TH', 'AE']) assert.equal(transferZone(code), 'asia');
  for (const code of ['GN', 'GH', 'NG', 'MA', 'FR', 'AU']) assert.equal(transferZone(code), 'restOfWorld');
  assert.equal(transferZone('XX'), undefined);
  assert.equal(updateDraft(emptyDraft, 'from', 'NG').send, 'NGN');
  assert.equal(updateDraft(emptyDraft, 'to', 'JP').receive, 'JPY');
  assert.equal(updateDraft(emptyDraft, 'to', 'XX').to, '');
});

test('matches all four official tariff directions while the application declines to estimate inactive corridors', async () => {
  const services = createPreviewServices([], tariffCorridors);
  assert.equal(tariffCorridors.length, tariffCases.length);
  for (const [selection, fromZone, toZone, min, max] of tariffCases) {
    const tariff = findTariff(tariffCorridors, selection.from, selection.to);
    assert.deepEqual([tariff.fromZone, tariff.toZone, tariff.minBasisPoints, tariff.maxBasisPoints], [fromZone, toZone, min, max]);
    assert.equal(tariff.active, false);
    assert.deepEqual(tariff.pairs, []);
    assert.deepEqual(await services.getEstimate(selection), { status: 'unavailable', reason: 'corridor-inactive' });
  }
  assert.deepEqual(await services.getEstimate({ ...choice, from: 'FR', to: 'US', send: 'EUR', receive: 'USD' }),
    { status: 'unavailable', reason: 'corridor-not-configured' });
  assert.deepEqual(estimate([record], choice, tariffCorridors), { status: 'unavailable', reason: 'corridor-inactive' });
});

test('the FR and EN public site shows the new positioning and has no retired links', async () => {
  const { outputFiles: [server] } = await build({
    absWorkingDir: root, entryPoints: ['src/web/render.tsx'], bundle: true,
    format: 'cjs', platform: 'node', packages: 'external', write: false
  });
  const module = { exports: {} };
  runInNewContext(server.text, { module, exports: module.exports, require: createRequire(import.meta.url), URLSearchParams });
  const { render, pages, retiredPublicPaths, url, isIndexable } = module.exports;
  for (const lang of ['fr', 'en']) {
    const home = render(lang, 'home');
    const route = accountPath(lang, 'login', 'wallet');
    const services = render(lang, 'expertise');
    assert.match(home, /<header class="site-header" data-editorial="true"/);
    assert.match(home, /<footer class="site-footer" data-editorial="true"/);
    assert.match(services, /data-public-design="expertise"/);
    assert.doesNotMatch(render(lang, 'login'), /data-editorial/);
    assert.match(render(lang, 'contact'), /src="\/assets\/public\.js"/);
    assert.match(render(lang, 'contact'), /id="public-inquiry"/);
    assert.match(render(lang, 'simulator'), /src="\/assets\/preview\.js"/);
    const simulation = render(lang, 'simulation');
    assert.match(simulation, /class="wallet-ticker sim-ticker-placeholder"/);
    assert.match(simulation, /Africa Global Logistics/);
    assert.match(simulation, /48 titres|48 instruments/);
    assert.doesNotMatch(simulation, /societe\/\?symbol=|company\/\?symbol=/);
    assert.doesNotMatch(simulation, /class="wallet-ticker sim-ticker"/);
    assert.match(render(lang, 'home', undefined, false, undefined, 'styles-version.css'), /href="\/assets\/styles-version\.css"/);
    const homeLink = `<a class="nav-home" href="${url(lang, 'home')}"`;
    const homeLabel = lang === 'fr' ? 'Accueil' : 'Home';
    assert.ok(home.includes(`${homeLink} aria-current="page">${homeLabel}</a>`));
    assert.ok(services.includes(`${homeLink}>${homeLabel}</a>`));
    assert.ok(services.indexOf(homeLink) < services.indexOf('class="nav-group"'));
    assert.match(home, /<script type="module" src="\/assets\/public\.js"/);
    assert.doesNotMatch(home, /src="\/assets\/client\.js"/);
    assert.match(render(lang, 'login'), /<script type="module" src="\/assets\/client\.js"/);
    const withPreloads = render(lang, 'home', undefined, false, { 'public.js': ['chunks/test.js'] });
    assert.match(withPreloads, /rel="modulepreload" href="\/assets\/chunks\/test\.js"/);
    assert.equal([...home.matchAll(/class="service-card"/g)].length, 5);
    assert.equal([...services.matchAll(/class="service-card"/g)].length, 5);
    const advice = lang === 'fr' ? 'Conseil financier' : 'Financial advice';
    const motto = lang === 'fr' ? 'La confiance au cœur de chaque ambition' : 'Trust at the heart of every ambition';
    assert.match(services, new RegExp('<h3>' + advice + '</h3><p>'));
    assert.ok(services.includes('href="' + url(lang, 'advice') + '"'));
    assert.ok(render(lang, 'advice').includes('href="' + url(lang, 'consult') + '"'));
    assert.equal(home.slice(0, home.indexOf('</header>')).includes(motto), false);
    assert.ok(home.includes('<span class="brand-name">SIRAX</span></a><p class="brand-footer-motto">' + motto + '</p>'));
    assert.ok(home.includes('href="' + route + '"'));
    const headline = lang === 'fr'
      ? '<h1>Investissez,<br/>gérez, transférez<br/>en toute confiance.</h1>'
      : '<h1>Invest, manage<br/>and transfer<br/>with confidence.</h1>';
    const signature = lang === 'fr' ? 'La finance au bout des doigts.' : 'Finance at your fingertips.';
    const mission = lang === 'fr' ? 'Relier les besoins d’épargne, d’investissement et de gestion de patrimoine.' : 'Connect savings, investment and wealth management needs.';
    assert.ok(home.includes(headline));
    assert.equal(home.includes(signature), false);
    for (const page of ['login', 'register']) {
      assert.ok(render(lang, page).includes(`<div class="auth-brand-copy"><span>SIRAX</span><p>${signature}</p></div>`));
    }
    assert.ok(render(lang, 'mission').includes(mission));
    for (const page of pages) {
      assert.ok(!retiredPublicPaths.includes(url(lang, page)));
      if (page === 'simulator' || page === 'request') continue;
      const html = render(lang, page, 'https://example.test');
      for (const path of [...retiredPublicPaths, url(lang, 'simulator'), url(lang, 'request')]) {
        assert.ok(!html.includes('href="' + path), lang + ' ' + page + ' links to ' + path);
      }
    }
    assert.match(render(lang, 'simulator'), /<form id="simulator"/);
    assert.doesNotMatch(render(lang, 'simulator'), /<option value="HK"/);
    assert.ok(render(lang, 'simulator').includes(accountPath(lang, 'login', 'transfer')));
  }
  assert.equal(isIndexable('simulator'), false);
  assert.equal(isIndexable('request'), false);
  assert.equal(isIndexable('wallet'), false);
  assert.equal(isIndexable('market'), false);
  assert.equal(isIndexable('company'), false);
  for (const lang of ['fr', 'en']) {
    const html = render(lang, 'wallet');
    assert.match(html, /<meta name="robots" content="noindex"/);
    assert.match(html, /rel="preconnect"[^>]+supabase\.co/);
    assert.match(html, /class="wallet-loading-line"/);
    assert.doesNotMatch(render(lang, 'home'), /rel="preconnect"[^>]+supabase\.co/);
    assert.doesNotMatch(html, /<input|<table/);
    assert.doesNotMatch(html, /class="site-header"|href="#simulator"/);
    assert.equal([...html.matchAll(/class="wallet-metric"/g)].length, 5);
    for (const section of ['dashboard', 'positions']) {
      assert.ok(html.includes(`href="#${section}"`) && html.includes(`id="${section}"`));
    }
    for (const active of ['history','cash-movements']) assert.ok(html.includes(`href="#${active}"`));
    for (const retired of ['performance','discover']) {
      assert.ok(!html.includes(`href="#${retired}"`) && !html.includes(`id="${retired}"`));
    }
    assert.ok(html.includes('href="#profile"') && html.includes(lang === 'fr' ? '>Profil<' : '>Profile<'));
    assert.ok(html.includes(lang === 'fr' ? 'Cotations indisponibles' : 'Quotes unavailable'));
    assert.ok(html.includes(lang === 'fr' ? 'Horodatage des cotations indisponible' : 'Market quote timestamp unavailable'));
    assert.ok(html.includes(lang === 'fr' ? 'Nombre de lignes détenues' : 'Number of holdings'));
    assert.ok(html.includes(lang === 'fr' ? 'Quantité totale de titres' : 'Total shares held'));
    assert.ok(html.includes(`href="${url(lang, 'market')}"`));
    const market = render(lang, 'market');
    assert.match(market, /<meta name="robots" content="noindex"/);
    assert.doesNotMatch(market, /class="site-header"/);
    for (const index of ['BRVM Composite', 'BRVM 30', 'BRVM Prestige']) assert.ok(market.includes(index));
    assert.ok(market.includes(`href="${url(lang, 'wallet')}"`));
    assert.ok(market.includes(lang === 'fr' ? 'Chargement du catalogue' : 'Loading the catalogue'));
    const company = render(lang, 'company');
    assert.match(company, /<meta name="robots" content="noindex"/);
    assert.match(company, /<script type="module" src="\/assets\/client\.js"/);
    assert.doesNotMatch(company, /Sonatel|class="site-header"/);
    assert.ok(company.includes(`href="${url(lang, 'market')}"`));
  }
});

test('wallet links reset transfer context and technical sign-in can recover its same-tab intent', () => {
  assert.equal(accountPath('fr', 'login', 'wallet'), '/fr/connexion/?flow=wallet');
  assert.equal(accountPath('en', 'login', 'transfer'), '/en/sign-in/?flow=transfer');
  assert.equal(readAccountFlow('?flow=wallet', 'transfer'), 'wallet');
  assert.equal(readAccountFlow('', 'transfer'), 'transfer');
  assert.equal(readAccountFlow('?flow=transfer', 'wallet'), 'transfer');
  assert.equal(readAccountFlow('', null), 'wallet');
  assert.equal(accountPath('fr', 'login', 'market'), '/fr/connexion/?flow=market');
  assert.equal(readAccountFlow('?flow=market', 'transfer'), 'market');
  assert.equal(readAccountFlow('', 'market'), 'market');
  assert.equal(readAccountFlow('?flow=company', 'transfer'), 'company');
  assert.equal(readAccountFlow('', 'company'), 'company');
});

test('verified issuer profiles can appear without quotes and preserve any existing market row', () => {
  assert.equal(companyProfile(' snts ').symbol, 'SNTS');
  assert.equal(companyProfile('UNKNOWN'), undefined);
  assert.equal(companyCatalogue(null).length, 1);
  assert.equal(companyCatalogue(null)[0].quote, null);
  const quoted = { symbol: 'SNTS', name: 'Sonatel', sector: null, quote: { price: 100 } };
  assert.deepEqual(companyCatalogue([quoted]), [quoted]);
  assert.equal(companyUrl('fr', 'SNTS'), '/fr/portefeuille/marche/societe/?symbol=SNTS');
  assert.equal(companyUrl('en', 'SNTS', '#company-financials'), '/en/portfolio/market/company/?symbol=SNTS#company-financials');
  assert.equal(companyUrl('en', 'SNTS', '#company-history'), '/en/portfolio/market/company/?symbol=SNTS#company-history');
  assert.equal(companyUrl('en', 'SNTS', '#unknown'), '/en/portfolio/market/company/?symbol=SNTS');
  assert.equal(companyUrl('en', 'https://example.test'), '/en/portfolio/market/');
  assert.equal(companyLoginPath('en', 'SNTS'), '/en/sign-in/?flow=company&symbol=SNTS');
});

test('market search is accent-insensitive and rankings use the validated reference date only', () => {
  const date = '2026-12-01';
  const row = (symbol, name, changePercent, at = date, sector = 'one') =>
    ({ symbol, name, sector: { id: sector }, quote: { date: at, price: 100, volume: 0, changePercent } });
  const equities = [
    row('Z', 'Équité', 10), row('A', 'Alpha', -4), row('B', 'Beta', 0, date, 'two'),
    row('OLD', 'Ancien', 30, '2026-11-30'), { symbol: 'N', name: 'Inconnue', sector: null, quote: null }
  ];
  assert.deepEqual(filterMarketEquities(equities, 'equite', '', '', date, 'fr').map(row => row.symbol), ['Z']);
  assert.deepEqual(filterMarketEquities(equities, 'OLD', '', 'up', date, 'fr'), []);
  assert.deepEqual(filterMarketEquities(equities, '', 'two', 'flat', date, 'fr').map(row => row.symbol), ['B']);
  const movers = marketMovers(equities, date);
  assert.deepEqual(movers.gainers.map(row => row.symbol), ['Z']);
  assert.deepEqual(movers.losers.map(row => row.symbol), ['A']);
  assert.equal(movers.up, null);
  assert.equal(marketMovers(equities.slice(0, 3), date).down, 1);
  assert.deepEqual(marketMovers(Array.from({ length: 7 }, (_, i) => row(String(i), 'Démo', i + 1)), date)
    .gainers.map(row => row.symbol), ['6', '5', '4', '3', '2']);
});

test('computes both fixed percentages with approved test rates and keeps fees separate', () => {
  for (const [index, amount, expected] of [[1, 0.5, 0.02], [3, 0.25, 0.02]]) {
    const selection = { ...tariffCases[index][0], amount };
    const pair = { ...selection, exchangeRate: { approved: true, value: 2 } };
    const tariff = { ...tariffCorridors[index], active: true, pairs: [pair] };
    assert.deepEqual(estimate([], selection, [tariff]), {
      status: 'available', quote: { amount, rate: 2, fee: null, commission: expected,
        commissionBasisPoints: tariff.minBasisPoints, received: amount * 2, total: amount + expected }
    });
    const withExtraFee = { ...tariff, pairs: [{ ...pair, extraFee: { approved: true, value: 0.005 } }] };
    const withUnapprovedFee = { ...tariff, pairs: [{ ...pair, extraFee: { approved: false, value: 100 } }] };
    assert.equal(estimate([], selection, [withExtraFee]).quote.fee, 0.01);
    assert.equal(estimate([], selection, [withExtraFee]).quote.total, index === 1 ? 0.53 : 0.28);
    assert.equal(estimate([], selection, [withUnapprovedFee]).quote.fee, null);
  }
});

test('range tariffs require an approved amount-based rule within the official bounds', () => {
  for (const index of [0, 2]) {
    const selection = { ...tariffCases[index][0], amount: 100 };
    const pair = { ...selection, exchangeRate: { approved: true, value: 2 } };
    const tariff = { ...tariffCorridors[index], active: true, pairs: [pair] };
    const pending = { status: 'unavailable', reason: 'commission-pending' };
    assert.deepEqual(estimate([], selection, [tariff]), pending);
    for (const rule of [
      { approved: false, value: () => tariff.minBasisPoints },
      { approved: true, value: () => tariff.maxBasisPoints + 1 },
      { approved: true, value: () => tariff.minBasisPoints - 1 },
      { approved: true, value: () => undefined }
    ]) {
      assert.deepEqual(estimate([], selection, [{ ...tariff, pairs: [{ ...pair, commissionRule: rule }] }]), pending);
    }
    const threshold = selection.send === 'XOF' ? 100n : 10_000n;
    const rule = { approved: true, value: minor => minor <= threshold ? tariff.minBasisPoints : tariff.maxBasisPoints };
    const active = { ...tariff, pairs: [{ ...pair, commissionRule: rule }] };
    const first = estimate([], selection, [active]).quote;
    assert.equal(first.commissionBasisPoints, tariff.minBasisPoints);
    assert.equal(first.commission, index === 0 ? 2 : 4);
    assert.equal(first.received, 200);
    assert.equal(estimate([], { ...selection, amount: 200 }, [active]).quote.commissionBasisPoints, tariff.maxBasisPoints);
  }
});

test('requires an exact country and currency pair and a positive approved exchange rate', () => {
  const [selection] = tariffCases[1];
  const pair = { ...selection };
  const tariff = { ...tariffCorridors[1], active: true, pairs: [pair] };
  const pending = { status: 'unavailable', reason: 'exchange-rate-pending' };
  assert.deepEqual(estimate([], selection, [tariff]), pending);
  for (const exchangeRate of [{ approved: false, value: 2 }, { approved: true, value: 0 }, { approved: true, value: NaN }]) {
    assert.deepEqual(estimate([], selection, [{ ...tariff, pairs: [{ ...pair, exchangeRate }] }]), pending);
  }
  for (const different of [{ from: 'DE' }, { receive: 'JPY' }]) {
    assert.deepEqual(estimate([], { ...selection, ...different }, [tariff]),
      { status: 'unavailable', reason: 'pair-not-configured' });
  }
  assert.deepEqual(estimate([], { ...selection, to: 'FR' }, [tariff]), { status: 'same-country' });
  assert.ok(transferCurrencies([], [{ ...tariff, pairs: [{ ...pair, send: 'BRL' }] }]).includes('BRL'));
});

test('rounds payout and each charge independently and sums the displayed principal and fees', () => {
  assert.deepEqual(estimate([record], choice), {
    status: 'available',
    quote: { amount: 101, rate: 0.005, fee: 2, commission: 1, received: 0.51, total: 104 }
  });
  const reverse = { from: 'IN', to: 'SN', send: 'INR', receive: 'XOF', amount: 1.01 };
  assert.deepEqual(estimate([{ ...reverse, approved: true, rate: 50, fee: 0.015, commission: 0.005 }], reverse), {
    status: 'available',
    quote: { amount: 1.01, rate: 50, fee: 0.02, commission: 0.01, received: 51, total: 1.04 }
  });
});

test('estimates use approved matching records only and reject unsuitable input', () => {
  assert.deepEqual(estimate([], choice), { status: 'unavailable' });
  assert.deepEqual(estimate([{ ...record, approved: false }], choice), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, amount: 101.5 }), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, receive: 'CNY' }), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, to: 'SN' }), { status: 'same-country' });
});

test('transfer input accepts both decimal separators and restricts precision by currency', () => {
  const base = { from: 'IN', to: 'SN', send: 'INR', receive: 'XOF' };
  for (const amount of ['12,30', '12.30']) {
    assert.deepEqual(validateTransfer({ ...base, amount }).selection, { ...base, amount: 12.3 });
  }
  assert.equal(validateTransfer({ ...base, amount: '  ' }).errors.amount, 'required');
  assert.equal(validateTransfer({ ...base, amount: '0,00' }).errors.amount, 'amountInvalid');
  assert.equal(validateTransfer({ ...base, amount: '12,301' }).errors.amount, 'amountPrecision');
  assert.equal(validateTransfer({ ...base, amount: '99999999999999999999999' }).errors.amount, 'amountRange');
});

test('inquiries reject whitespace and malformed addresses and trim valid input', () => {
  const body = { name: '   ', email: 'hello@wrong..test', subject: ' ', message: '   ' };
  assert.deepEqual(validateInquiry('contact', body).errors, {
    name: 'required', email: 'emailInvalid', subject: 'required', message: 'required'
  });
  assert.deepEqual(validateInquiry('consultation', {
    name: ' Test ', email: ' edit+test@example.test ', subject: '', message: ' Example '
  }).inquiry, { kind: 'consultation', name: 'Test', email: 'edit+test@example.test', message: 'Example' });
  assert.equal(validateInquiry('contact', { ...body, message: 'x'.repeat(2001) }).errors.message, 'tooLong');
  assert.equal(validateInquiry('contact', { ...body, email: '<name>@example.test' }).errors.email, 'emailInvalid');
});

test('the current preview cannot transmit and contact links require individual approval', async () => {
  const preview = createPreviewServices([]);
  assert.equal(preview.inquiryAvailable, false);
  assert.deepEqual(await preview.submitInquiry({ kind: 'consultation', name: 'Test', email: 'example@example.test', message: 'Fixture' }),
    { status: 'unavailable' });
  assert.deepEqual(approvedContactLinks(), { phone: undefined, whatsapp: undefined });
  assert.deepEqual(approvedContactLinks({
    phone: { approved: true, number: '+12025550104' },
    whatsapp: { approved: false, number: '+12025550104' }
  }), { phone: { number: '+12025550104', href: 'tel:+12025550104' }, whatsapp: undefined });
  assert.deepEqual(approvedContactLinks({ whatsapp: { approved: true, number: '+12025550104' } }),
    { phone: undefined, whatsapp: { href: 'https://wa.me/12025550104' } });
  assert.equal(approvedContactLinks({ whatsapp: { approved: true, number: 'https://example.test' } }).whatsapp, undefined);
});
