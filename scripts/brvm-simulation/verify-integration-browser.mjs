import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyBrowser({ origin, fixturePassword, email, adminEmail, browserMfaCode }) {
  const scratch = await mkdtemp(join(tmpdir(), 'sirax-integrated-browser-'));
  const browser = spawn(process.env.SIRAX_BROWSER_BIN, [
    '--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--no-proxy-server',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+scratch,'about:blank'
  ], { windowsHide:true, stdio:'ignore' });
  const calls = new Map();
  let sequence = 0;
  let socket;
  function send(method, params={}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => {
        calls.delete(id);
        reject(new Error('Chromium CDP timed out: '+method));
      },20_000);
      calls.set(id,{resolve,reject,timer});
      socket.send(JSON.stringify({id,method,params,sessionId}));
    });
  }
  try {
    let address;
    for (let attempt=0; attempt<100 && browser.exitCode===null; attempt++) {
      const endpoint = await readFile(join(scratch,'DevToolsActivePort'),'utf8').catch(()=>null);
      const match = endpoint?.match(/^(\d+)\r?\n(\/devtools\/browser\/[a-z0-9-]+)\s*$/i);
      if (match) {
        address = 'ws://127.0.0.1:'+match[1]+match[2];
        break;
      }
      await sleep(100);
    }
    assert.ok(address,'Chromium did not expose its local DevTools endpoint.');
    socket = new WebSocket(address);
    await once(socket,'open',{signal:AbortSignal.timeout(10000)});
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      const callback = calls.get(message.id);
      if (!callback) return;
      calls.delete(message.id);
      clearTimeout(callback.timer);
      if (message.error) callback.reject(new Error(message.error.message));
      else callback.resolve(message.result);
    });
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const cdp=(method,params)=>send(method,params,sessionId);
    const evaluate = async expression => (await cdp('Runtime.evaluate',{expression, returnByValue:true})).result.value;
    async function wait(expression, diagnostic = 'document.body?.innerText?.slice(0,800)') {
      for(let i=0; i<200; i++) {
        if (await evaluate(expression)) return;
        await sleep(130);
      }
      throw new Error('Navigation check timed out: ' + expression + ' · ' + await evaluate(diagnostic));
    }
    const navigate = path => cdp('Page.navigate',{url:origin+path});
    const click = selector => evaluate('document.querySelector('+JSON.stringify(selector)+')?.click()');
    const pathEquals = path => 'location.pathname==='+JSON.stringify(path);
    async function setInput(selector,value) {
      await evaluate('(()=>{const input=document.querySelector('+JSON.stringify(selector)+');'+
        'Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,'+JSON.stringify(value)+');'+
        'input.dispatchEvent(new Event("input",{bubbles:true}));})()');
    }
    async function confirmOrder() {
      await wait('!!document.querySelector(".sim-orders form button:not([disabled])")');
      await setInput('.sim-orders input[name=quantity]', '1');
      await click('.sim-orders form button');
      await wait('!!document.querySelector(".sim-order-review button.primary:not([disabled])")',
        'document.querySelector(".sim-orders")?.innerText.slice(0,1400)');
      assert.ok(await evaluate('document.querySelector(".sim-order-review").innerText.includes("XOF")'));
      await click('.sim-order-review button.primary');
    }
    await navigate('/fr/portefeuille/marche-simule/societe/?symbol=SNTS');
    await wait(pathEquals('/fr/connexion/')+' && location.search.includes("simulationCompany") && location.search.includes("SNTS")');
    await wait('!!document.querySelector(".languages a[lang=en][href*=simulationCompany]")');
    await click('.languages a[lang=en]');
    await wait(pathEquals('/en/sign-in/')+' || (document.documentElement.lang==="en" && location.search.includes("simulationCompany") && !!document.querySelector("input[name=password]"))');
    async function signIn(address) {
      await wait('!!document.querySelector("input[name=password]")');
      const values = JSON.stringify([['email',address],['password',fixturePassword]]);
      await evaluate('(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set; for(const [name,value] of '+
        values+'){const input=document.querySelector("input[name="+name+"]");set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));input.dispatchEvent(new Event("change",{bubbles:true}));}})()');
      await sleep(200);
      await evaluate('document.querySelector("input[name=password]").form.requestSubmit()');
    }
    await signIn(email);
    await wait(pathEquals('/en/portfolio/simulated-market/company/')+' && location.search==="?symbol=SNTS" && document.body.innerText.includes("Last simulated quote")');
    assert.equal(await evaluate('!!document.querySelector(".sim-orders input[name=quantity]")'),false);
    assert.equal(await evaluate("!!document.querySelector('.sim-integration a[href$=\"/admin/\"]')"),false);
    const sectionHeadings = ['company-overview','company-financials','company-documents'];
    for (const [index, heading] of [[0,sectionHeadings[0]],[2,sectionHeadings[1]],[3,sectionHeadings[2]]]) {
      await click('.sim-market nav.market-history-ranges button:nth-child('+(index+1)+')');
      await wait('!!document.getElementById('+JSON.stringify(heading)+')');
      assert.equal(await evaluate(JSON.stringify(sectionHeadings)+'.filter(id=>document.getElementById(id)).length'),1);
    }
    await click('.sim-market nav.market-history-ranges button:nth-child(2)');

    await click('[aria-controls="simulation-ticket"]');
    await wait('!!document.querySelector(".sim-orders input[name=quantity]")');
    await confirmOrder();
    await wait('document.querySelector(".sim-orders")?.innerText.includes("2 share(s)")');

    const layouts = [
      {width:1440,menu:'.wallet-desktop-nav'}, {width:768,menu:'.wallet-tablet-nav'}, {width:390,menu:'.wallet-mobile-nav details'}
    ].flatMap(layout=>[
      {...layout,market:'/fr/portefeuille/marche-simule/',portfolio:'/fr/portefeuille/',official:'/fr/portefeuille/marche/',label:'MARCHÉ SIMULÉ'},
      {...layout,market:'/en/portfolio/simulated-market/',portfolio:'/en/portfolio/',official:'/en/portfolio/market/',label:'SIMULATED MARKET'}
    ]);
    const timings = [];
    for (const layout of layouts) {
      await cdp('Emulation.setDeviceMetricsOverride',{width:layout.width,height:900,deviceScaleFactor:1,mobile:false});
      await navigate(layout.portfolio);
      const link = layout.menu+' a[href="'+layout.market+'"]';
      await wait('!!document.querySelector('+JSON.stringify(link)+')');
      if (layout.width<1000) await evaluate('document.querySelector('+JSON.stringify(layout.menu)+').open=true');
      assert.ok(await evaluate('document.querySelector('+JSON.stringify(link)+').getBoundingClientRect().height>0'));
      const marketStart = performance.now();
      await click(link);
      await wait(pathEquals(layout.market)+' && document.body.innerText.includes('+JSON.stringify(layout.label)+') && !!document.querySelector(".sim-table")');
      const catalogueMs = Math.round(performance.now() - marketStart);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
      await wait('document.querySelector(".sim-catalogue [role=status]")?.textContent.includes("48")');
      await wait('!!document.querySelector(".sim-ticker")');
      await setInput('.sim-catalogue input[type=search]','SNTS');
      const documentStart = await evaluate('performance.timeOrigin');
      const listing = (layout.width<571 ? '.sim-catalogue .market-mobile-equities ' : '.sim-catalogue .market-table ')+'a[href$="symbol=SNTS"]';
      await wait('!!document.querySelector('+JSON.stringify(listing)+')');
      await evaluate(`(() => {
        const request = window.fetch;
        const pending = new Promise(resolve => window.releaseCompanyQuote = resolve);
        window.fetch = async (input, init) => {
          const endpoint = new URL(input instanceof Request ? input.url : input, location.href);
          if (endpoint.pathname.endsWith('/brvm-simulation') && typeof init?.body === 'string') {
            const body = JSON.parse(init.body);
            if (body.resource === 'market' && body.symbol === 'SNTS') {
              window.companyQuoteWaiting = true;
              await pending;
            }
          }
          return request(input, init);
        };
      })()`);
      const companyStart = performance.now();
      await click(listing);
      await wait('new URLSearchParams(location.search).get("symbol")==="SNTS" && !!document.querySelector("[aria-controls=simulation-ticket]")');
      const companyMs = Math.round(performance.now() - companyStart);
      await wait('window.companyQuoteWaiting === true');
      assert.ok(await evaluate('document.querySelector(".sim-trade-summary time")?.dateTime'));
      await evaluate('window.releaseCompanyQuote()');
      assert.equal(await evaluate('!!document.querySelector(".sim-orders input[name=quantity]")'),false);
      assert.equal(await evaluate('document.activeElement.id'), 'simulation-heading');
      const backStart = performance.now();
      await evaluate('history.back()');
      await wait(pathEquals(layout.market)+' && document.querySelector(".sim-catalogue input[type=search]")?.value==="SNTS"');
      timings.push({locale: layout.label === 'MARCHÉ SIMULÉ' ? 'fr' : 'en', width:layout.width,
        catalogueMs, companyMs, returnMs:Math.round(performance.now() - backStart)});
      assert.equal(await evaluate('performance.timeOrigin'), documentStart);
      await navigate(layout.official);
      await wait('!!document.querySelector("#market-heading")');
      await wait('document.body.innerText.includes('+JSON.stringify(layout.label==='MARCHÉ SIMULÉ'?'Cotations indisponibles':'Quotes unavailable')+')');
      assert.equal(await evaluate('!!document.querySelector(".sim-market")'),false);
      const issuerLink = (layout.width<640 ? '.market-mobile-equities ' : '.market-table ')+'a[href$="symbol=BICB"]';
      const selector = JSON.stringify(issuerLink);
      await wait('!!document.querySelector('+selector+')');
      if (layout.width<640) await evaluate('document.querySelector('+selector+').closest("details").open=true');
      assert.ok(await evaluate('document.querySelector('+selector+').getBoundingClientRect().height>0'));
      await click(issuerLink);
      await wait('location.search==="?symbol=BICB" && !!document.getElementById("company-overview")');
      await click('a[href="#company-quotes"]');
      await wait('!!document.getElementById("company-quotes") && location.hash==="#company-quotes"');
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
      assert.equal(await evaluate('!!document.querySelector(".sim-market")'),false);
    }
    console.log('Chromium · navigation locale (ms) : ' + JSON.stringify(timings));
    await navigate('/fr/portefeuille/marche-simule/societe/?symbol=SICC');
    await wait('document.querySelector(".sim-market")?.innerText.includes("Titre suspendu")');
    assert.equal(await evaluate('!!document.querySelector("[aria-controls=simulation-ticket]")'),false);
    console.log('Chromium : fiche BICB accessible depuis le catalogue en FR/EN à 1440/768/390 px.');
    await navigate('/fr/portefeuille/#history');
    await wait('document.body.innerText.includes("Historique des ordres et exécutions")');
    await navigate('/fr/portefeuille/#positions');
    await wait('document.body.innerText.includes("Espèces réservées") && !!document.querySelector(".portfolio-instruments a")');
    await click('.portfolio-instruments a');
    await wait('!!document.querySelector(".sim-portfolio tbody") && document.body.innerText.includes("PRU")');
    const sellLink = '.sim-portfolio a[href*="symbol=SNTS&side=sell"]';
    await wait('!!document.querySelector('+JSON.stringify(sellLink)+')');
    await click(sellLink);
    await wait('location.search.includes("side=sell") && document.querySelector(".sim-orders select[name=side]")?.value==="sell"');
    await confirmOrder();
    await wait('document.querySelector(".sim-orders")?.innerText.includes("1 titre(s)")');
    await navigate('/en/portfolio/#performance');
    await wait('document.body.innerText.includes("Return unavailable")');
    await navigate('/fr/portefeuille/marche-simule/admin/');
    await wait('document.body.innerText.includes("Accès refusé")');
    if (browserMfaCode) {
      await cdp('Storage.clearDataForOrigin',{origin,storageTypes:'all'});
      await navigate('/fr/portefeuille/marche-simule/');
      await wait(pathEquals('/fr/connexion/')+' && new URLSearchParams(location.search).get("flow")==="simulation"');
      await signIn(email);
      await wait(pathEquals('/fr/portefeuille/marche-simule/')+' && !!document.querySelector(".sim-table")');
      await navigate('/fr/portefeuille/#history');
      await wait('!!document.querySelector(".sim-orders details") && document.querySelector(".sim-orders details summary").textContent.includes("Vente")');
    }
    await cdp('Storage.clearDataForOrigin',{origin,storageTypes:'all'});
    await navigate('/en/portfolio/simulated-market/admin/');
    await wait(pathEquals('/en/sign-in/')+' && location.search.includes("simulationAdmin")');
    await signIn(adminEmail);
    if (browserMfaCode) {
      await wait('!!document.querySelector("input[autocomplete=one-time-code]")');
      assert.ok(await evaluate(pathEquals('/en/sign-in/')));
      const code = await browserMfaCode();
      await evaluate('(()=>{const input=document.querySelector("input[autocomplete=one-time-code]");'+
        'Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,'+JSON.stringify(code)+');'+
        'input.dispatchEvent(new Event("input",{bubbles:true}));input.form.requestSubmit();})()');
    }
    await wait(pathEquals('/en/portfolio/simulated-market/admin/')+' && document.body.innerText.includes("Engine log")');
    assert.ok(await evaluate('!!document.querySelector(".sim-order-form input[name=reason]")'));
    console.log('Chromium : connexion, achat et vente confirmés, catalogue et fiches FR/EN à 1440/768/390 px, historique, positions, performance et accès administrateur vérifiés.');
  } finally {
    if (browser.exitCode===null) {
      if (socket?.readyState === WebSocket.OPEN) await send('Browser.close').catch(()=>browser.kill());
      else browser.kill();
    }
    socket?.close();
    if (browser.exitCode===null) {
      await Promise.race([once(browser,'exit'),sleep(5000)]);
    }
    await rm(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
  }
}
