import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyBrowser({ origin, fixturePassword, email, adminEmail, browserMfaCode }) {
  const scratch = await mkdtemp(join(tmpdir(), 'sirax-integrated-browser-'));
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  const browser = spawn(process.env.SIRAX_BROWSER_BIN, [
    '--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--no-proxy-server',
    '--remote-debugging-port='+port,'--user-data-dir='+scratch,'about:blank'
  ], { windowsHide:true, stdio:'ignore' });
  let socket;
  try {
    let tab;
    for (let i=0; i<80; i++) {
      try {
        tab = (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)}).then(r => r.json())).find(item => item.type==='page');
        if (tab) break;
      } catch { /* Browser is starting. */ }
      await sleep(150);
    }
    assert.ok(tab, 'Browser did not start');
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(new Error('Edge CDP connection timed out')),10_000);
      socket.addEventListener('open',() => { clearTimeout(timer); resolve(); },{once:true});
      socket.addEventListener('error',error => { clearTimeout(timer); reject(error); },{once:true});
    });
    const calls = new Map();
    let sequence = 0;
    socket.addEventListener('message', ({data}) => {
      const message = JSON.parse(data);
      const callback = calls.get(message.id);
      if (!callback) return;
      calls.delete(message.id);
      clearTimeout(callback.timer);
      if (message.error) callback.reject(new Error(message.error.message));
      else callback.resolve(message.result);
    });
    function cdp(method, params={}) {
      const id = ++sequence;
      return new Promise((resolve,reject) => {
        const timer = setTimeout(() => {
          calls.delete(id);
          reject(new Error('Edge CDP timed out: '+method));
        },10_000);
        calls.set(id,{resolve,reject,timer});
        socket.send(JSON.stringify({id,method,params}));
      });
    }
    const evaluate = async expression => (await cdp('Runtime.evaluate',{expression, returnByValue:true})).result.value;
    async function wait(expression) {
      for(let i=0; i<200; i++) {
        if (await evaluate(expression)) return;
        await sleep(130);
      }
      throw new Error('Navigation check timed out: ' + expression + ' · ' + await evaluate('document.body?.innerText?.slice(0,800)'));
    }
    const navigate = path => cdp('Page.navigate',{url:origin+path});
    const click = selector => evaluate('document.querySelector('+JSON.stringify(selector)+')?.click()');
    const pathEquals = path => 'location.pathname==='+JSON.stringify(path);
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
    await wait('!!document.querySelector(".sim-orders input[name=quantity]")');
    assert.equal(await evaluate("!!document.querySelector('.sim-integration a[href$=\"/admin/\"]')"),false);

    await wait('!!document.querySelector(".sim-orders form button:not([disabled])")');
    await evaluate('document.querySelector(".sim-orders input[name=quantity]").value="1";document.querySelector(".sim-orders form").requestSubmit()');
    await wait('document.querySelector(".sim-orders")?.innerText.includes("2 share(s)")');

    const layouts = [
      {width:1440, market:'/fr/portefeuille/marche-simule/', portfolio:'/fr/portefeuille/', official:'/fr/portefeuille/marche/', menu:'.wallet-desktop-nav', label:'MARCHÉ SIMULÉ'},
      {width:768, market:'/en/portfolio/simulated-market/', portfolio:'/en/portfolio/', official:'/en/portfolio/market/', menu:'.wallet-tablet-nav', label:'SIMULATED MARKET'},
      {width:390, market:'/fr/portefeuille/marche-simule/', portfolio:'/fr/portefeuille/', official:'/fr/portefeuille/marche/', menu:'.wallet-mobile-nav details', label:'MARCHÉ SIMULÉ'}
    ];
    for (const layout of layouts) {
      await cdp('Emulation.setDeviceMetricsOverride',{width:layout.width,height:900,deviceScaleFactor:1,mobile:false});
      await navigate(layout.portfolio);
      const link = layout.menu+' a[href="'+layout.market+'"]';
      await wait('!!document.querySelector('+JSON.stringify(link)+')');
      if (layout.width<1000) await evaluate('document.querySelector('+JSON.stringify(layout.menu)+').open=true');
      assert.ok(await evaluate('document.querySelector('+JSON.stringify(link)+').getBoundingClientRect().height>0'));
      await click(link);
      await wait(pathEquals(layout.market)+' && document.body.innerText.includes('+JSON.stringify(layout.label)+') && !!document.querySelector(".sim-table")');
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
      await click('.sim-table a[href$="symbol=SNTS"]');
      await wait('location.search==="?symbol=SNTS" && !!document.querySelector(".sim-orders input[name=quantity]")');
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
    console.log('Navigateur Edge : fiche BICB accessible depuis le catalogue en FR/EN à 1440/768/390 px.');
    await navigate('/fr/portefeuille/#history');
    await wait('document.body.innerText.includes("Historique des ordres et exécutions")');
    await navigate('/fr/portefeuille/#positions');
    await wait('document.body.innerText.includes("Espèces réservées") && !!document.querySelector(".portfolio-instruments a")');
    await click('.portfolio-instruments a');
    await wait('!!document.querySelector(".sim-portfolio tbody") && document.body.innerText.includes("PRU")');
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
    console.log('Navigateur Edge : connexion via formulaire SIRAX, retour bilingue, menu à 1440/768/390 px, ordre, historique, positions, performance et accès administrateur vérifiés.');
  } finally {
    socket?.close();
    if (browser.exitCode===null) {
      browser.kill();
      await Promise.race([once(browser,'exit'),sleep(5000)]);
    }
    await rm(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
  }
}
