import { marketCompanies } from '../../../src/config/marketCompanies.ts';
import { generateTick, reconcileSimulationUniverse, marketOpen, marketOpenOn, nextMarketTime, sessionDate, simulationConfig, startSimulation, tickCount, tickMs } from '../../../src/core/marketSimulation.ts';
import type { SimulationState, SimulationTick } from '../../../src/core/marketSimulation.ts';
import type { CatalogueIssuer } from '../../../src/core/market.ts';
export type MarketView = 'full' | 'summary' | 'history';
export type SimulationTimings = Record<string, number>;

export interface Query {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Database extends Query {
  transaction<T>(work: (tx: Query) => Promise<T>, timings?: SimulationTimings): Promise<T>;
}

interface Clock {
  at: string;
  state: SimulationState;
  slot_minutes?: number;
}
type EngineSettings = { paused: boolean; resume_pending: boolean; next_minutes: number | null;
  next_volatility: number | null; volatility: number };

export interface SimulationDay {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  liquidity: number;
}

async function saveTicks(db: Query, ticks: (SimulationTick & { universeVersion?: number })[], managed: boolean) {
  if (!ticks.length) return;
  await db.query(`
    insert into sirax_brvm_simulation.ticks (at, session_date, composite_cents${managed ? ',universe_version' : ''})
    select input.at, (input.at at time zone 'UTC')::date, input.composite${managed ? ',input.version' : ''}
    from jsonb_to_recordset($1::text::jsonb) input(at timestamptz, composite integer, version integer)
  `, [JSON.stringify(ticks.map(tick => ({ at: new Date(tick.at), composite: tick.compositeCents, version: tick.universeVersion ?? 1 })))]);
  await db.query(`
    insert into sirax_brvm_simulation.quotes (at, symbol, price, liquidity)
    select input.at, input.symbol, input.price, input.liquidity
    from jsonb_to_recordset($1::text::jsonb) input(at timestamptz, symbol text, price integer, liquidity integer)
  `, [JSON.stringify(ticks.flatMap(tick => tick.quotes.map(quote => ({ at: new Date(tick.at), ...quote }))))]);
}

type EngineConfig = NonNullable<Parameters<typeof generateTick>[2]>;
type SessionQuote = SimulationDay & {symbol:string; used:number};

function sessionQuotes(date: string, symbol: string, consumption: string) {
  return `select q.symbol, to_char(t.session_date,'YYYY-MM-DD') as date,
    (array_agg(price order by q.at))[1] as open, max(price) as high, min(price) as low,
    (array_agg(price order by q.at desc))[1] as close, sum(liquidity)::integer as volume,
    (array_agg(liquidity order by q.at desc))[1] as liquidity, ${consumption} as used
    from sirax_brvm_simulation.quotes q join sirax_brvm_simulation.ticks t on q.at=t.at
    where t.session_date=${date} and (${symbol}::text is null or q.symbol=${symbol}) group by q.symbol,t.session_date`;
}

function consumedAt(at: string) {
  return `coalesce((select used::integer from sirax_brvm_simulation.consumption
    where at=${at} and symbol=q.symbol),0)`;
}

export function simulationStore(db: Database, config: EngineConfig = simulationConfig, ordersEnabled = false, portfolioEnabled = false, separateWorkerRole = true, managedUniverse = false) {
  async function initialize(now: number, hosted = false) {
    await db.transaction(async tx => {
      await tx.query('select pg_advisory_xact_lock(4984854,1)');
      const existing = (await tx.query<{ config: EngineConfig }>('select config from sirax_brvm_simulation.clock')).rows[0];
      if (existing) {
        if (existing.config.seed !== config.seed || existing.config.volatilityBps !== config.volatilityBps ||
            existing.config.limitBps !== config.limitBps) throw new Error('Simulation settings differ from the saved history.');
        return;
      }
      const day = 86_400_000;
      const sessions: number[] = [];
      let previous = marketOpenOn(now, 1);
      for (let i = 0; i < (hosted ? 1 : 30); i++) {
        previous = marketOpenOn(previous - day, -1);
        sessions.unshift(previous);
      }
      const symbols = hosted ? (await tx.query<{symbol: string}>(
        'select symbol from sirax_brvm_simulation.universe_at($1)', [new Date(sessions[0])]
      )).rows.map(row => row.symbol) : marketCompanies.map(company => company.symbol);
      if (!symbols.length) throw new Error('The simulation universe is empty.');
      let state = startSimulation(symbols);
      for (const start of sessions) {
        const ticks: SimulationTick[] = [];
        for (let at = start; marketOpen(at); at += tickMs) {
          const point = generateTick(state, at, config);
          state = point.state;
          ticks.push(point.tick);
        }
        await saveTicks(tx, ticks, managedUniverse);
      }
      const close = sessions[sessions.length - 1] + 6 * 60 * 60_000;
      await tx.query('insert into sirax_brvm_simulation.clock (id,at,state,config) values (1,$1,$2::text::jsonb,$3::text::jsonb)', [new Date(close), JSON.stringify(state), JSON.stringify(config)]);
    });
  }

  async function advance(now: number, accelerated: boolean, hosted = false) {
    return db.transaction(async tx => {
      const { at, state: lastState, slot_minutes } = (await tx.query<Clock>(
        'select * from sirax_brvm_simulation.clock where id = 1 for update'
      )).rows[0];
      const settings = portfolioEnabled ? (await tx.query<EngineSettings>('select * from sirax_brvm_simulation.engine_settings where id=1')).rows[0] : undefined;
      let state = lastState;
      const previous = new Date(at).getTime();
      if (settings?.paused) return previous;
      let cursor = previous;
      let minutes = slot_minutes ?? 5;
      let volatility = settings?.volatility ?? config.volatilityBps;
      let applied = false;
      const ticks: (SimulationTick & { universeVersion?: number })[] = [];
      const slots: { at: number; minutes: number }[] = [];
      if (settings?.resume_pending && !accelerated) {
        const today = sessionDate(now);
        const nextMinutes = lastState.date!==today ? settings.next_minutes ?? minutes : minutes;
        const aligned = Math.floor(now/(nextMinutes*60_000))*(nextMinutes*60_000);
        if (marketOpen(cursor) && sessionDate(cursor)!==today) {
          cursor = Date.parse(sessionDate(cursor)+'T15:00:00Z');
          slots.push({ at:cursor, minutes });
        }
        if (marketOpen(aligned) && nextMarketTime(cursor,minutes*60_000)<aligned) {
          // Advance directly to a fresh observed slot. Skipped ticks remain gaps.
          if (settings.next_minutes && lastState.date!==today) {
            minutes=nextMinutes;
            volatility=settings.next_volatility ?? volatility;
            applied=true;
          }
          cursor = aligned-minutes*60_000;
        } else if (!marketOpen(now) && nextMarketTime(cursor,minutes*60_000)<=now) {
          const close = Date.parse(today+'T15:00:00Z');
          if (marketOpen(close-minutes*60_000) && close<=now && close>cursor) slots.push({ at:close, minutes });
          cursor = Math.max(cursor,close<=now ? close : Date.parse(today+'T00:00:00Z'));
        }
      }
      for (let count = 0; count < (accelerated ? 1 : hosted ? 12 : 72); count++) {
        const next = nextMarketTime(cursor, minutes*60_000);
        if (!accelerated && next > now) break;
        if (settings?.next_minutes && !applied && marketOpen(next) && lastState.date !== sessionDate(next)) {
          minutes = settings.next_minutes;
          volatility = settings.next_volatility ?? volatility;
          applied = true;
        }
        cursor = next;
        slots.push({ at:cursor, minutes });
        if (marketOpen(cursor)) {
          if (managedUniverse && state.date !== sessionDate(cursor)) {
            const { rows } = await tx.query<{symbol:string}>('select symbol from sirax_brvm_simulation.universe_at($1)', [new Date(cursor)]);
            state = reconcileSimulationUniverse(state, rows.map(row => row.symbol), config.seed);
          }
          const result = generateTick(state, cursor, { ...config,volatilityBps:volatility },360/minutes);
          state = result.state;
          ticks.push({ ...result.tick, universeVersion: state.universeVersion });
        }
      }
      if (cursor !== previous) {
        await saveTicks(tx, ticks, managedUniverse);
        if (portfolioEnabled) {
          for (const slot of slots.filter(slot => marketOpen(slot.at) && slot.minutes!==5)) {
            await tx.query('update sirax_brvm_simulation.ticks set expected_slots=$2 where at=$1',
              [new Date(slot.at),360/slot.minutes]);
          }
        }
        if (ordersEnabled) {
          if (separateWorkerRole) await tx.query('set local role sirax_sim_orders_worker');
          for (const slot of slots) {
            // Historical ticks may be rebuilt after a halt. Orders only match in the current slot.
            if (!hosted || !marketOpen(slot.at) || now - slot.at < slot.minutes * 60_000) {
              await tx.query('select sirax_brvm_simulation.settle_slot($1)', [new Date(slot.at)]);
            }
            if (portfolioEnabled && new Date(slot.at).getUTCHours()===15 && new Date(slot.at).getUTCMinutes()===0) {
              await tx.query('select sirax_brvm_simulation.capture_close($1,$2)',[new Date(slot.at),slot.minutes]);
            }
          }
          if (separateWorkerRole) await tx.query('reset role');
        }
        await tx.query('update sirax_brvm_simulation.clock set at=$1,state=$2::text::jsonb where id=1', [new Date(cursor), JSON.stringify(state)]);
        if (portfolioEnabled) {
          await tx.query('update sirax_brvm_simulation.clock set slot_minutes=$1 where id=1',[minutes]);
          await tx.query(`update sirax_brvm_simulation.engine_settings set resume_pending=false,volatility=$1,
            next_minutes=case when $2 then null else next_minutes end,
            next_volatility=case when $2 then null else next_volatility end where id=1`,[volatility,applied]);
        }
      }
      return cursor;
    });
  }

  async function read(symbol?: string, hosted = false, view: MarketView = 'full', timings?: SimulationTimings) {
    const result = await db.transaction(async tx => {
      let start = performance.now();
      const clock = (await tx.query<Clock & {
        paused:boolean; quotes_at:string; basket:Record<string,string>; catalogue:CatalogueIssuer[]; quotes:SessionQuote[];
      }>(`
        with selection as (select $1::text as basket_symbol,$2::text as catalogue_symbol)
        select at,state,
          ${portfolioEnabled && view !== 'history' ? '(select paused or resume_pending from sirax_brvm_simulation.engine_settings where id=1)' : 'false'} as paused,
          (select at from sirax_brvm_simulation.ticks order by at desc limit 1) as quotes_at,
          ${managedUniverse && view !== 'history' ? `coalesce((select jsonb_object_agg(u.symbol,u.name)
            from sirax_brvm_simulation.universe_at(c.at) u where basket_symbol is null or u.symbol=basket_symbol),'{}'::jsonb)` : "'{}'::jsonb"} as basket,
          ${hosted && view !== 'history' ? `coalesce((select jsonb_agg(data) from sirax_brvm_simulation.training_issuers()
            where catalogue_symbol is null or symbol=catalogue_symbol),'[]'::jsonb)` : 'null'} as catalogue,
          ${view === 'summary' ? `coalesce((select jsonb_agg(quote) from (
            ${sessionQuotes("(c.state->>'date')::date", 'basket_symbol', ordersEnabled ? consumedAt('c.at') : '0')}
          ) quote),'[]'::jsonb)` : 'null'} as quotes
        from sirax_brvm_simulation.clock c cross join selection
      `, [view === 'summary' ? symbol ?? null : null, symbol ?? null])).rows[0];
      if (timings) timings.marketMetadata = performance.now() - start;
      const at = new Date(clock.at).getTime();
      const open = marketOpen(at);
      start = performance.now();
      const aggregate = view === 'history' ? [] : view === 'summary' ? clock.quotes :
        (await tx.query<SessionQuote>(sessionQuotes('$1', 'null', ordersEnabled && open ? consumedAt('$2') : '0'),
          [clock.state.date, ...ordersEnabled && open ? [clock.at] : []])).rows;
      if (timings) timings.marketQuotes = performance.now() - start;
      start = performance.now();
      const history = symbol && view !== 'summary' ? (await tx.query<Omit<SimulationDay, 'liquidity'>>(`
        select to_char(t.session_date,'YYYY-MM-DD') as date,
          (array_agg(price order by q.at))[1] as open, max(price) as high, min(price) as low,
          (array_agg(price order by q.at desc))[1] as close, sum(liquidity)::integer as volume
        from sirax_brvm_simulation.quotes q join sirax_brvm_simulation.ticks t on q.at=t.at
        where q.symbol=$1 and ($2::boolean=false or t.session_date<$3)
        group by t.session_date having count(*)=${portfolioEnabled ? 'max(t.expected_slots)' : '$4'} order by t.session_date desc limit 120
      `, [symbol, open, sessionDate(at), ...portfolioEnabled ? [] : [tickCount]])).rows.reverse() : [];
      const compositeHistory = view === 'summary' || view === 'history' && symbol ? [] : (await tx.query<{ date: string; close: number }>(`
        select to_char(session_date,'YYYY-MM-DD') as date,
          (array_agg(composite_cents order by at desc))[1]::float8 / 100 as close
        from sirax_brvm_simulation.ticks where ($1::boolean=false or session_date<$2)
          ${managedUniverse ? 'and universe_version=$3' : ''}
        group by session_date having count(*)=${portfolioEnabled ? 'max(expected_slots)' : '$3'} order by session_date desc limit 120
      `, [open, sessionDate(at), ...(managedUniverse ? [clock.state.universeVersion ?? 1] : portfolioEnabled ? [] : [tickCount])])).rows.reverse();
      if (timings) timings.marketHistory = performance.now() - start;
      return {
        kind: 'simulation' as const, now: new Date(at).toISOString(), open, paused:clock.paused,
        composite: clock.state.compositeCents / 100, compositeHistory, universeVersion: clock.state.universeVersion ?? 1,
        historyThrough: sessionDate(open ? marketOpenOn(at - 86_400_000, -1) : at),
        quotesAt: new Date(clock.quotes_at).toISOString(),
        equities: aggregate.map(({used, ...row}) => ({
          ...row, name: clock.basket[row.symbol] ?? marketCompanies.find(company => company.symbol === row.symbol)?.name ?? row.symbol,
          tradable: !managedUniverse || Object.hasOwn(clock.basket, row.symbol),
          availableLiquidity: ordersEnabled ? (open && (!managedUniverse || Object.hasOwn(clock.basket, row.symbol)) ? row.liquidity - used : 0) : undefined,
          change: row.close - clock.state.previousClose[row.symbol],
          changePercent: (row.close / clock.state.previousClose[row.symbol] - 1) * 100
        })),
        history, catalogue: clock.catalogue ?? undefined
      };
    }, timings);
    return result;
  }

  return { initialize, advance, read };
}

export type SimulationSnapshot = Awaited<ReturnType<ReturnType<typeof simulationStore>['read']>>;

