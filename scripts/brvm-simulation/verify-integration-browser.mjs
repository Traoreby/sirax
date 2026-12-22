import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyBrowser({ origin, fixturePassword, email, adminEmail, browserMfaCode }) {
  const scratch = await mkdtemp(join(process.cwd(), '.preview', 'sirax-integrated-browser-'));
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
    for (let attempt=0; attempt<150; attempt++) {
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
    await cdp('Page.enable',{});
    await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
      window.siraxVitals = {cls:0, shifts:[]};
      window.auditMarketViews = [];
      const auditFetch = window.fetch;
      window.fetch = function(input, init) {
        try {
          const body = JSON.parse(init?.body || '{}');
          if (body.resource === 'market') window.auditMarketViews.push(body.payload?.view || 'full');
        } catch {}
        return auditFetch.call(this, input, init);
      };
      let windowStart = -1, lastShift = 0, sessionShift = 0;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (entry.hadRecentInput) continue;
          window.siraxVitals.shifts.push({at:Math.round(entry.startTime), value:entry.value,
            nodes:entry.sources.map(({node,previousRect,currentRect})=>({
              target:node && (node.id || node.getAttribute?.('class') || node.nodeName),
              from:[previousRect.x,previousRect.y,previousRect.width,previousRect.height],
              to:[currentRect.x,currentRect.y,currentRect.width,currentRect.height]
            }))});
          if (windowStart < 0 || entry.startTime-lastShift >= 1000 || entry.startTime-windowStart >= 5000) {
            windowStart = entry.startTime;
            sessionShift = 0;
          }
          lastShift = entry.startTime;
          sessionShift += entry.value;
          window.siraxVitals.cls = Math.max(window.siraxVitals.cls,sessionShift);
        }
      }).observe({type:'layout-shift',buffered:true});
      new PerformanceObserver(list => {
        const last = list.getEntries().at(-1);
        if (last) window.siraxVitals.lcp = Math.round(last.startTime);
      }).observe({type:'largest-contentful-paint',buffered:true});
      const interactions = new Map();
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (!entry.interactionId) continue;
          interactions.set(entry.interactionId, Math.max(interactions.get(entry.interactionId) || 0, entry.duration));
        }
        const durations = [...interactions.values()].sort((a,b)=>b-a);
        window.siraxVitals.interactions = performance.interactionCount || durations.length;
        window.siraxVitals.inp = durations[Math.floor(window.siraxVitals.interactions/50)];
      }).observe({type:'event',buffered:true,durationThreshold:16});
    `});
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
      const side=await evaluate('document.querySelector(".sim-orders select[name=side]").value');
      const reviewStarted=performance.now();
      await click('.sim-orders form button');
      await wait('!!document.querySelector(".sim-order-review button.primary:not([disabled])")',
        'document.querySelector(".sim-orders")?.innerText.slice(0,1400)');
      const reviewMs=Math.round(performance.now()-reviewStarted);
      assert.ok(await evaluate('document.querySelector(".sim-order-review").innerText.includes("XOF")'));
      const confirmationStarted=performance.now();
      await click('.sim-order-review button.primary');
      await wait('!!document.querySelector(".sim-order-receipt[data-status=filled]")');
      const confirmationMs=Math.round(performance.now()-confirmationStarted);
      await wait('!!document.querySelector(".sim-orders form button:not([disabled])")');
      console.log('Chromium · ordre confirmé en recette locale (ms) : '+JSON.stringify({
        side,reviewMs,confirmationMs,balancesMs:Math.round(performance.now()-confirmationStarted)
      }));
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
    assert.equal(await evaluate('!!document.querySelector("#company-overview,#company-financials,#company-documents")'),false);
    assert.ok(await evaluate('!!document.querySelector(".sim-trade-actions .sirax-market-buy") && !!document.querySelector(".sim-trade-actions .sirax-market-sell")'));
    await evaluate(`(() => {
      const fetchOriginal = window.fetch;
      window.auditHistoryReads = 0;
      window.fetch = async (input, init) => {
        if (typeof init?.body === 'string' && init.body.includes('"view":"history"')) window.auditHistoryReads++;
        return fetchOriginal(input, init);
      };
    })()`);
    await wait('!!document.querySelector(".sim-chart-slot")');
    await evaluate('document.querySelector(".sim-chart-slot").scrollIntoView()');
    await wait('!!document.querySelector(".sim-chart h2")');
    await click('.sim-chart .market-history-ranges button:nth-child(1)');
    await click('.sim-chart .market-history-ranges button:nth-child(2)');
    const historyReads = await evaluate('window.auditHistoryReads');
    assert.ok(historyReads<=1, 'Changing the chart period must not duplicate the network request');
    console.log('Chromium · changement de période de l’historique : '+historyReads+' appel(s) réseau observé(s).');

    await evaluate(`(() => {
      const original = window.fetch;
      const waiting = new Promise(resolve => window.releaseTicketRead = resolve);
      window.ticketReads = 0;
      window.fetch = async (input, init) => {
        if (typeof init?.body === 'string') {
          const body = JSON.parse(init.body);
          if (body.resource === 'orders' && body.write === false) {
            window.ticketReads++;
            await waiting;
          }
        }
        return original(input, init);
      };
    })()`);
    const ticketStarted = performance.now();
    await click('[aria-controls="simulation-ticket"]');
    await wait('!!document.querySelector(".sim-orders input[name=quantity]") && window.ticketReads === 1');
    const ticketReadyMs = Math.round(performance.now() - ticketStarted);
    assert.ok(await evaluate('document.querySelector(".sim-orders form button").disabled'));
    await setInput('.sim-orders input[name=quantity]', '1');
    await wait('document.querySelector(".sim-orders")?.innerText.includes("Indicative estimate")');
    assert.ok(await evaluate('document.querySelector(".sim-orders form button").disabled'));
    await evaluate('window.releaseTicketRead()');
    await wait('!!document.querySelector(".sim-orders form button:not([disabled])")');
    console.log('Chromium : ticket et estimation visibles avant réponse privée, soumission bloquée, lecture unique ('+ticketReadyMs+' ms).');
    await confirmOrder();
    await wait('Array.from(document.querySelectorAll(".sim-orders dt")).some(dt=>dt.textContent.includes("Available shares")&&dt.nextElementSibling.textContent==="2")');
    await click(".sim-order-dialog-header button");
    await wait('!document.querySelector(".sim-order-dialog")');

    const layouts = [
      {width:1440,menu:'.wallet-desktop-nav'}, {width:768,menu:'.wallet-tablet-nav'}, {width:390,menu:'.wallet-mobile-nav details'}
    ].flatMap(layout=>[
      {...layout,market:'/fr/portefeuille/marche-simule/',portfolio:'/fr/portefeuille/',official:'/fr/portefeuille/marche/',label:'Marché simulé'},
      {...layout,market:'/en/portfolio/simulated-market/',portfolio:'/en/portfolio/',official:'/en/portfolio/market/',label:'Simulated market'}
    ]);
    if (process.env.SIRAX_BROWSER_PERFORMANCE === '1') {
      const recorded = [];
      await cdp('Network.enable',{});
      const until = () => wait('!!document.querySelector(".sim-ticker") && !!document.querySelector(".sirax-market-list .sirax-market-profile")');
      const openPositions = async portfolio => {
        await navigate(portfolio);
        await wait(pathEquals(portfolio)+' && !!document.querySelector(".wallet-shell")');
        await evaluate('location.hash="positions"');
        await wait(pathEquals(portfolio)+' && !!document.querySelector(".portfolio-positions-page")');
      };
      // Allow observer entries to flush without waiting on animation frames in a throttled tab.
      const pauseForPaint = () => sleep(100);
      async function trustedClick(selector) {
        const locate = `(() => {
          const node = document.querySelector(${JSON.stringify(selector)});
          if (!node?.getClientRects().length) return null;
          node.scrollIntoView({block:'center'});
          const rect = node.getBoundingClientRect();
          return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        })()`;
        let point;
        for (let attempt = 0; attempt < 20 && !point; attempt++) {
          point = await evaluate(locate);
          if (!point) await sleep(25);
        }
        assert.ok(point, `Visible element required for pointer interaction: ${selector}`);
        const mouse = {x:point.x,y:point.y,button:'left',clickCount:1};
        await cdp('Input.dispatchMouseEvent',{...mouse,type:'mousePressed'});
        await cdp('Input.dispatchMouseEvent',{...mouse,type:'mouseReleased'});
      }
      const selectedWidth = Number(process.env.SIRAX_BROWSER_PERFORMANCE_WIDTH) || 0;
      for (const {width,market,portfolio,label,menu} of layouts.filter(layout=>!selectedWidth || layout.width===selectedWidth)) {
        const group = [];
        await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        for (let attempt=0; attempt<4; attempt++) {
          await openPositions(portfolio);
          await evaluate('sessionStorage.removeItem("sirax.simulation.market.v1")');
          await cdp('Network.clearBrowserCache',{});
          await cdp('Network.setCacheDisabled',{cacheDisabled:true});
          let start = performance.now();
          await navigate(market);
          await wait('[...document.querySelectorAll(".sirax-market-row")].some(node=>node.getClientRects().length>0)');
          const firstDirectory = Math.round(performance.now()-start);
          await until();
          const cold = Math.round(performance.now()-start);
          await pauseForPaint();
          const coldVitals = await evaluate('window.siraxVitals');
          const coldRequests = await evaluate(`performance.getEntriesByType('resource').filter(r=>
            r.name.includes('/auth/v1/') || r.name.endsWith('/functions/v1/brvm-simulation'))
            .map(r=>({path:new URL(r.name).pathname,ms:Math.round(r.duration)}))`);
          const network = await evaluate(`(() => {
            const resources = performance.getEntriesByType('resource');
            const navigation = performance.getEntriesByType('navigation')[0];
            return {requests: resources.length, firstResponse: Math.round(navigation.responseStart),
              scriptBytes:resources.filter(r=>new URL(r.name).pathname.endsWith('.js')).reduce((n,r)=>n+r.encodedBodySize,0),
              cssBytes:resources.filter(r=>new URL(r.name).pathname.endsWith('.css')).reduce((n,r)=>n+r.encodedBodySize,0)};
          })()`);
          assert.ok(coldRequests.some(request => request.path === '/functions/v1/brvm-simulation'));
          assert.equal(coldRequests.some(request => request.path === '/auth/v1/user'), false,
            'The protected market read should open the catalogue without a separate browser user lookup');
          await cdp('Network.setCacheDisabled',{cacheDisabled:false});
          const coldDocument = await evaluate('performance.timeOrigin');
          await cdp('Page.reload',{});
          await wait('performance.timeOrigin!=='+coldDocument+' && !!document.querySelector(".sim-ticker")');
          const warmedDocument = await evaluate('performance.timeOrigin');
          start = performance.now();
          await cdp('Page.reload',{});
          await wait('performance.timeOrigin!=='+warmedDocument+' && !!document.querySelector(".sim-ticker")');
          const warm = Math.round(performance.now()-start);
          await pauseForPaint();
          const warmVitals = await evaluate('window.siraxVitals');
          const warmMarketViews = await evaluate('window.auditMarketViews');
          await setInput('.sim-catalogue input[type=search]','SNTS');
          const listing = '.sirax-market-list .sirax-market-profile[href$="symbol=SNTS"]';
          await wait('!!document.querySelector('+JSON.stringify(listing)+')');
          start = performance.now();
          await trustedClick(listing);
          await wait('new URLSearchParams(location.search).get("symbol")==="SNTS" && !!document.querySelector("[aria-controls=simulation-ticket]")');
          const company = Math.round(performance.now()-start);
          start = performance.now();
          await trustedClick('[aria-controls="simulation-ticket"]');
          await wait('!!document.querySelector(".sim-orders input[name=quantity]")');
          const ticket = Math.round(performance.now()-start);
          await trustedClick(".sim-order-dialog-header button");
          await wait('!document.querySelector(".sim-order-dialog")');
          start = performance.now();
          await trustedClick('.sim-market .wallet-heading a');
          await until();
          const back = Math.round(performance.now()-start);
          await pauseForPaint();
          const interactions = await evaluate('window.siraxVitals');
          await openPositions(portfolio);
          const marketLink = menu+' a[href="'+market+'"]';
          await wait('!!document.querySelector('+JSON.stringify(marketLink)+')');
          if (width<1000) await evaluate('document.querySelector('+JSON.stringify(menu)+').open=true');
          start = performance.now();
          await trustedClick(marketLink);
          await until();
          group.push({firstDirectory,cold,warm,company,ticket,back,positions:Math.round(performance.now()-start),
            lcp:coldVitals.lcp, cls:coldVitals.cls, warmLcp:warmVitals.lcp, warmCls:warmVitals.cls,
            shifts:coldVitals.shifts, inp:interactions.inp ?? null,
            interactions:interactions.interactions ?? 0, coldRequests, network, warmMarketViews});
          console.log('Chromium · échantillon : '+JSON.stringify({width,label,attempt:attempt+1,...group.at(-1)}));
        }
        recorded.push(...group);
        console.log('Chromium · performance par profil : '+JSON.stringify({width,label,group}));
      }
      const percentiles = values => {
        const numbers = values.filter(value=>typeof value==='number').sort((a,b)=>a-b);
        const n=numbers.length;
        return n ? {n,p50:numbers[Math.ceil(n*.5)-1],p95:numbers[Math.ceil(n*.95)-1],max:numbers[n-1]} : {n};
      };
      console.log('Chromium · percentiles : '+JSON.stringify(Object.fromEntries(
        ['cold','warm','company','ticket','back','positions','lcp','cls','warmLcp','warmCls','inp']
          .map(key=>[key,percentiles(recorded.map(row=>row[key]))]))));
    }
    const timings = [];
    for (const layout of layouts) {
      await cdp('Emulation.setDeviceMetricsOverride',{width:layout.width,height:900,deviceScaleFactor:1,mobile:false});
      await cdp('Network.enable',{});
      await cdp('Network.setCacheDisabled',{cacheDisabled:true});
      await navigate(layout.portfolio);
      const link = layout.menu+' a[href="'+layout.market+'"]';
      await wait('!!document.querySelector('+JSON.stringify(link)+')');
      if (layout.width<1000) await evaluate('document.querySelector('+JSON.stringify(layout.menu)+').open=true');
      assert.ok(await evaluate('document.querySelector('+JSON.stringify(link)+').getBoundingClientRect().height>0'));
      await evaluate('sessionStorage.removeItem("sirax.simulation.market.v1")');
      const marketStart = performance.now();
      await click(link);
      await wait(pathEquals(layout.market)+' && document.body.innerText.includes('+JSON.stringify(layout.label)+') && !!document.querySelector(".sim-catalogue input:enabled")');
      const catalogueControlsMs = Math.round(performance.now() - marketStart);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
      await wait('document.querySelector(".sim-catalogue [role=status]")?.textContent.includes("48")');
      await wait('!!document.querySelector(".sim-ticker")');
      const catalogueMs = Math.round(performance.now() - marketStart);
      const vitals = await evaluate(`({
        ttfb:Math.round(performance.getEntriesByType('navigation')[0].responseStart),
        fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
        ...window.siraxVitals
      })`);
      await cdp('Network.setCacheDisabled',{cacheDisabled:false});
      await setInput('.sim-catalogue input[type=search]','SNTS');
      const documentStart = await evaluate('performance.timeOrigin');
      const listing = '.sim-catalogue .sirax-market-profile[href$="symbol=SNTS"]';
      await wait('!!document.querySelector('+JSON.stringify(listing)+')');
      await evaluate(`(() => {
        const request = window.fetch;
        const pending = new Promise(resolve => window.releaseCompanyQuote = resolve);
        window.fetch = async (input, init) => {
          const endpoint = new URL(input instanceof Request ? input.url : input, location.href);
          if (endpoint.pathname.endsWith('/brvm-simulation') && typeof init?.body === 'string') {
            const body = JSON.parse(init.body);
            if (body.resource === 'market' && body.payload.view === 'summary' && body.symbol === 'SNTS') {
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
      const ticketStart = performance.now();
      await click('[aria-controls="simulation-ticket"]');
      await wait('!!document.querySelector(".sim-orders input[name=quantity]")');
      const ticketMs = Math.round(performance.now() - ticketStart);
      await click(".sim-order-dialog-header button");
      await wait('!document.querySelector(".sim-order-dialog")');
      const backStart = performance.now();
      await evaluate('history.back()');
      await wait(pathEquals(layout.market)+' && document.querySelector(".sim-catalogue input[type=search]")?.value==="SNTS"');
      const returnMs = Math.round(performance.now() - backStart);
      assert.equal(await evaluate('performance.timeOrigin'), documentStart);
      const warmStart = performance.now();
      await cdp('Page.reload',{});
      await wait('performance.timeOrigin!=='+documentStart+' && !!document.querySelector(".sim-ticker") && document.querySelector(".sim-catalogue input")?.value==="SNTS"');
      timings.push({locale: layout.label === 'Marché simulé' ? 'fr' : 'en', width:layout.width,
        catalogueControlsMs, catalogueMs, companyMs, ticketMs, returnMs, warmReloadMs:Math.round(performance.now()-warmStart), vitals});
      await navigate(layout.official);
      await wait('!!document.querySelector("#market-heading")');
      await wait('document.body.innerText.includes('+JSON.stringify(layout.label==='Marché simulé'?'Cotations indisponibles':'Quotes unavailable')+')');
      assert.equal(await evaluate('!!document.querySelector(".sim-market")'),false);
      const issuerLink = '.sirax-market-list a[href$="symbol=BICB"]';
      const selector = JSON.stringify(issuerLink);
      await wait('!!document.querySelector('+selector+')');

      assert.ok(await evaluate('document.querySelector('+selector+').getBoundingClientRect().height>0'));
      await click(issuerLink);
      await wait('location.search==="?symbol=BICB" && !!document.getElementById("company-quotes")');
      assert.equal(await evaluate('!!document.querySelector("#company-overview,#company-financials,#company-documents")'),false);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
      assert.equal(await evaluate('!!document.querySelector(".sim-market")'),false);
    }
    console.log('Chromium · navigation locale (ms) : ' + JSON.stringify(timings));
    await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    const marketPath='/fr/portefeuille/marche-simule/';
    await navigate(marketPath);
    await wait('!!document.querySelector(".sim-ticker") && !!document.querySelector(".sim-catalogue select")');
    await evaluate(`(() => {
      const filters = document.querySelectorAll('.sim-catalogue select');
      filters[0].value='TEL';
      filters[0].dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await wait('new URLSearchParams(location.search).get("sector")==="TEL"');
    await setInput('.sim-catalogue input[type=search]','SNTS');
    await wait('!!document.querySelector(".sirax-market-list a[href*=SNTS]") && location.search.includes("q=SNTS")');
    await click('.sirax-market-star');
    await wait('document.querySelector(".sirax-market-star")?.getAttribute("aria-pressed")==="true"');
    await click('.sim-favorites-filter');
    await wait('location.search.includes("favorites=1")');
    const marketUrl = await evaluate("location.href");
    await click('.sirax-market-buy');
    await wait('!!document.querySelector("#simulation-ticket[open] input[name=quantity]")');
    assert.equal(await evaluate("location.href"),marketUrl);
    assert.equal(await evaluate('document.querySelector("#simulation-ticket select[name=side]")?.value'),'buy');
    await wait('!!document.querySelector(".sim-order-dialog form button:not([disabled])")');
    await evaluate('(()=>{const select=document.querySelector(".sim-order-dialog form select:not([name])");select.value="limit";select.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await wait('!!document.querySelector(".sim-order-dialog input[name=limit]")');
    await setInput('.sim-order-dialog input[name=quantity]','1');
    await setInput('.sim-order-dialog input[name=limit]','1');
    await click('.sim-order-dialog form button');
    await wait('!!document.querySelector(".sim-order-dialog .sim-order-review button.primary:not([disabled])")');
    await click('.sim-order-dialog .sim-order-review button.primary');
    await wait('!!document.querySelector(".sim-order-dialog .sim-order-receipt[data-status=pending]")');
    await wait('!!document.querySelector(".sim-order-dialog-header button:not([disabled])")');
    await click(".sim-order-dialog-header button");
    await wait('!document.querySelector(".sim-order-dialog")');
    await wait(pathEquals(marketPath)+' && location.search.includes("favorites=1") && !!document.querySelector(".sirax-market-star")');
    await click('.sim-favorites-filter');
    await wait('!location.search.includes("favorites=1")');
    await click('.wallet-desktop-nav a[href$="#positions"]');
    await wait(pathEquals('/fr/portefeuille/')+' && location.hash==="#positions"');
    await wait('!!document.querySelector(".portfolio-open-orders summary")');
    await click('.portfolio-open-orders summary');
    await wait('!!document.querySelector(".portfolio-open-orders .sim-orders details summary")');
    await click('.wallet-desktop-nav a[href="#history"]');
    await wait('location.hash==="#history" && !!document.querySelector(".history-filters")');
    await click('.history-filter-actions .outline');
    await wait('!!document.querySelector(".account-history-order .history-status[data-status=pending]")');
    await evaluate('(()=>{const select=[...document.querySelectorAll(".history-filters select")].at(-1);select.value="pending";select.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await click('.history-filter-actions .primary');
    await wait('document.querySelectorAll(".account-history-order").length===1 && !!document.querySelector(".history-status[data-status=pending]")');
    await click('.account-history-order summary');
    await wait('!!document.querySelector(".history-order-detail .history-events li")');
    await click('.history-order-detail > button');
    await wait('!!document.querySelector(".history-cancel .primary:not([disabled])")');
    await click('.history-cancel .primary');
    await wait('document.querySelector(".account-history")?.textContent.includes("Ordre actualisé") && document.querySelector(".account-history")?.textContent.includes("Aucune opération pour cette période.")');
    await click('.wallet-desktop-nav a[href="#positions"]');
    await wait('location.hash==="#positions" && !!document.querySelector(".portfolio-open-orders summary")');
    await click('.portfolio-open-orders summary');
    await wait('document.querySelector(".portfolio-open-orders")?.textContent.includes("Aucun ordre en cours")');
    await click('.portfolio-open-orders summary');
    await wait('!!document.querySelector(\'.wallet-desktop-nav a[href$="/marche-simule/"]\')');
    const portfolioBackStart = performance.now();
    await click('.wallet-desktop-nav a[href$="/marche-simule/"]');
    await wait(pathEquals(marketPath)+' && !!document.querySelector(".sim-ticker") && document.querySelector(".sim-catalogue input")?.value==="SNTS"');
    assert.ok(await evaluate('location.search.includes("sector=TEL") && document.title.includes("Marché simulé")'));
    console.log('Chromium · retour positions → marché (ms) : '+Math.round(performance.now()-portfolioBackStart));
    await evaluate(`(() => {
      const originalFetch = window.fetch;
      window.fetch = async (input, init) => {
        const endpoint = new URL(input instanceof Request ? input.url : input, location.href);
        if (endpoint.pathname.endsWith('/brvm-simulation') && typeof init?.body === 'string') {
          const body = JSON.parse(init.body);
          if (body.resource === 'market' && body.payload.view === 'summary') {
            window.fetch = originalFetch;
            throw new TypeError('Test connection loss');
          }
        }
        return originalFetch(input, init);
      };
      document.dispatchEvent(new Event('visibilitychange'));
    })()`);
    await wait('document.querySelector(".sim-retry")?.textContent.includes("Connexion interrompue") && !!document.querySelector(".sim-ticker")');
    await click('.sim-retry button');
    await wait('!!document.querySelector(".sim-ticker") && !document.querySelector(".sim-retry")');
    await evaluate('document.dispatchEvent(new Event("visibilitychange"))');
    console.log('Chromium : filtres, cache après retour portefeuille, perte réseau, dernier instantané et reprise vérifiés.');
    await navigate('/fr/portefeuille/marche-simule/societe/?symbol=SICC');
    await wait('document.querySelector(".sim-market")?.innerText.includes("Titre suspendu")');
    assert.equal(await evaluate('!!document.querySelector("[aria-controls=simulation-ticket]")'),false);
    console.log('Chromium : fiche BICB accessible depuis le catalogue en FR/EN à 1440/768/390 px.');
    await navigate('/fr/portefeuille/#history');
    await wait('location.hash==="#history" && !!document.querySelector(".history-filters")');
    await click('.history-filter-actions .outline');
    await wait('!!document.querySelector(".account-history-order summary")');
    assert.equal(await evaluate('!!document.querySelector("a[href=\\"#performance\\"],a[href=\\"#discover\\"]")'),false);
    await click('.account-history-order summary');
    await wait('!!document.querySelector(".history-events li")');
    await navigate('/fr/portefeuille/#cash-movements');
    await wait('!!document.querySelector(".history-filters")');
    await click('.history-filter-actions .outline');
    await wait('!!document.querySelector(".account-history-cash[data-direction=debit]") && !!document.querySelector(".account-history-cash[data-direction=credit]")');
    await click('.account-history-cash summary');
    await wait('!!document.querySelector(".account-history-cash[open] .history-reference")');
    await navigate('/fr/portefeuille/#positions');
    for (const width of [1440,768,390]) {
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await wait('!!document.querySelector(".portfolio-value-amount") && !!document.querySelector(".portfolio-holding summary")');
      assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'));
    }
    await click('.portfolio-holding summary');
    const sellLink = '.portfolio-holding[open] button[aria-haspopup="dialog"]';
    await wait('!!document.querySelector('+JSON.stringify(sellLink)+')');
    await click(sellLink);
    await wait('location.hash==="#positions" && document.querySelector(".sim-order-dialog select[name=side]")?.value==="sell"');
    await confirmOrder();
    await click(".sim-order-dialog-header button");
    await wait('!document.querySelector(".sim-order-dialog") && document.querySelector(".portfolio-holding summary span:nth-child(2) strong")?.textContent==="1"');
    await navigate('/en/portfolio/#performance');
    await wait('location.hash==="#positions" && !!document.querySelector(".portfolio-value-amount")');
    for (const width of [1440,768,390]) {
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      for (const locale of ['fr','en']) {
        const wallet=locale==='fr'?'/fr/portefeuille/':'/en/portfolio/';
        await navigate(wallet+'#history');
        await wait('!!document.querySelector(".history-filters")');
        await click('.history-filter-actions .outline');
        await wait('!!document.querySelector(".account-history-order")');
        assert.ok(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'));
        await navigate(wallet+'#cash-movements');
        await wait('!!document.querySelector(".history-filters")');
        await click('.history-filter-actions .outline');
        await wait('!!document.querySelector(".account-history-cash")');
        assert.ok(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'));
      }
    }
    console.log('Chromium : historique et relevé réels FR/EN, détails, crédits et débits, 1440/768/390 px.');
    await navigate('/fr/portefeuille/marche-simule/admin/');
    await wait('document.body.innerText.includes("Accès refusé")');
    if (browserMfaCode) {
      await cdp('Storage.clearDataForOrigin',{origin,storageTypes:'all'});
      await navigate('/fr/portefeuille/marche-simule/');
      await wait(pathEquals('/fr/connexion/')+' && new URLSearchParams(location.search).get("flow")==="simulation"');
      await signIn(email);
      await wait(pathEquals('/fr/portefeuille/marche-simule/')+' && !!document.querySelector(".sirax-market-list")');
      await navigate('/fr/portefeuille/#history');
      await wait('!!document.querySelector(".history-filters")');
      await click('.history-filter-actions .outline');
      await wait('!!document.querySelector(".account-history-order[data-side=sell]")');
      await navigate('/fr/portefeuille/#positions');
      await wait('document.querySelector(".portfolio-holding summary span:nth-child(2) strong")?.textContent==="1"');
      await click(".portfolio-open-orders summary");
      await wait('document.querySelector(".portfolio-open-orders")?.textContent.includes("Aucun ordre en cours")');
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
    console.log('Chromium : connexion, achat et vente dans le dialogue, ordre limité et annulation depuis les positions, anciennes rubriques redirigées, catalogue FR/EN à 1440/768/390 px et accès administrateur vérifiés.');
  } finally {
    if (socket?.readyState === WebSocket.OPEN) await send('Browser.close').catch(()=>browser.kill());
    else if (browser.exitCode===null) browser.kill();
    socket?.close();
    if (browser.exitCode===null) {
      await Promise.race([once(browser,'exit'),sleep(5000)]);
    }
    await rm(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
  }
}
