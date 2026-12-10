import { marketCompanies } from '../../src/config/marketCompanies';
import { generateTick, marketOpen, marketOpenOn, nextMarketTime, sessionDate, simulationConfig, startSimulation, tickCount, tickMs } from '../../src/core/marketSimulation';
import type { SimulationState, SimulationTick } from '../../src/core/marketSimulation';

interface Query {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

interface Database extends Query {
  transaction<T>(work: (tx: Query) => Promise<T>): Promise<T>;
}

interface Clock {
  at: string;
  state: SimulationState;
}

export interface SimulationDay {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  liquidity: number;
}

async function saveTicks(db: Query, ticks: SimulationTick[]) {
  if (!ticks.length) return;
  await db.query(`
    insert into sirax_brvm_simulation.ticks (at, session_date, composite_cents)
    select input.at, (input.at at time zone 'UTC')::date, input.composite
    from jsonb_to_recordset($1::jsonb) input(at timestamptz, composite integer)
  `, [JSON.stringify(ticks.map(tick => ({ at: new Date(tick.at), composite: tick.compositeCents })))]);
  await db.query(`
    insert into sirax_brvm_simulation.quotes (at, symbol, price, liquidity)
    select input.at, input.symbol, input.price, input.liquidity
    from jsonb_to_recordset($1::jsonb) input(at timestamptz, symbol text, price integer, liquidity integer)
  `, [JSON.stringify(ticks.flatMap(tick => tick.quotes.map(quote => ({ at: new Date(tick.at), ...quote }))))]);
}

type EngineConfig = NonNullable<Parameters<typeof generateTick>[2]>;

export function simulationStore(db: Database, config: EngineConfig = simulationConfig, ordersEnabled = false) {
  async function initialize(now: number) {
    await db.transaction(async tx => {
      await tx.query('lock table sirax_brvm_simulation.clock in exclusive mode');
      const existing = (await tx.query<{ config: EngineConfig }>('select config from sirax_brvm_simulation.clock')).rows[0];
      if (existing) {
        if (existing.config.seed !== config.seed || existing.config.volatilityBps !== config.volatilityBps ||
            existing.config.limitBps !== config.limitBps) throw new Error('Simulation settings differ from the saved history.');
        return;
      }
      const day = 86_400_000;
      const sessions: number[] = [];
      let previous = marketOpenOn(now, 1);
      for (let i = 0; i < 30; i++) {
        previous = marketOpenOn(previous - day, -1);
        sessions.unshift(previous);
      }
      let state = startSimulation(marketCompanies.map(company => company.symbol));
      for (const start of sessions) {
        const ticks: SimulationTick[] = [];
        for (let at = start; marketOpen(at); at += tickMs) {
          const point = generateTick(state, at, config);
          state = point.state;
          ticks.push(point.tick);
        }
        await saveTicks(tx, ticks);
      }
      const close = sessions[sessions.length - 1] + 6 * 60 * 60_000;
      await tx.query('insert into sirax_brvm_simulation.clock values (1,$1,$2,$3)', [new Date(close), state, config]);
    });
  }

  async function advance(now: number, accelerated: boolean) {
    return db.transaction(async tx => {
      const { at, state: lastState } = (await tx.query<Clock>(
        'select at, state from sirax_brvm_simulation.clock where id = 1 for update'
      )).rows[0];
      let state = lastState;
      const previous = new Date(at).getTime();
      let cursor = previous;
      const ticks: SimulationTick[] = [];
      const slots: number[] = [];
      for (let count = 0; count < (accelerated ? 1 : 72); count++) {
        const next = nextMarketTime(cursor);
        if (!accelerated && next > now) break;
        cursor = next;
        slots.push(cursor);
        if (marketOpen(cursor)) {
          const result = generateTick(state, cursor, config);
          state = result.state;
          ticks.push(result.tick);
        }
      }
      if (cursor !== previous) {
        await saveTicks(tx, ticks);
        if (ordersEnabled) {
          await tx.query('set local role sirax_sim_orders_worker');
          for (const slot of slots) {
            await tx.query('select sirax_brvm_simulation.settle_slot($1)', [new Date(slot)]);
          }
          await tx.query('reset role');
        }
        await tx.query('update sirax_brvm_simulation.clock set at=$1,state=$2 where id=1', [new Date(cursor), state]);
      }
      return cursor;
    });
  }

  async function read(symbol?: string) {
    return db.transaction(async tx => {
      const clock = (await tx.query<Clock>('select at,state from sirax_brvm_simulation.clock')).rows[0];
      const at = new Date(clock.at).getTime();
      const open = marketOpen(at);
      const aggregate = (await tx.query<SimulationDay & { symbol: string }>(`
        select q.symbol, to_char(t.session_date,'YYYY-MM-DD') as date,
          (array_agg(price order by q.at))[1] as open, max(price) as high, min(price) as low,
          (array_agg(price order by q.at desc))[1] as close, sum(liquidity)::integer as volume,
          (array_agg(liquidity order by q.at desc))[1] as liquidity
        from sirax_brvm_simulation.quotes q join sirax_brvm_simulation.ticks t on q.at=t.at
        where t.session_date=$1 group by q.symbol,t.session_date
      `, [clock.state.date])).rows;
      const history = symbol ? (await tx.query<Omit<SimulationDay, 'liquidity'>>(`
        select to_char(t.session_date,'YYYY-MM-DD') as date,
          (array_agg(price order by q.at))[1] as open, max(price) as high, min(price) as low,
          (array_agg(price order by q.at desc))[1] as close, sum(liquidity)::integer as volume
        from sirax_brvm_simulation.quotes q join sirax_brvm_simulation.ticks t on q.at=t.at
        where q.symbol=$1 and ($2::boolean=false or t.session_date<$3)
        group by t.session_date having count(*)=$4 order by t.session_date desc limit 120
      `, [symbol, open, sessionDate(at), tickCount])).rows.reverse() : [];
      const compositeHistory = (await tx.query<{ date: string; close: number }>(`
        select to_char(session_date,'YYYY-MM-DD') as date,
          (array_agg(composite_cents order by at desc))[1]::float8 / 100 as close
        from sirax_brvm_simulation.ticks where ($1::boolean=false or session_date<$2)
        group by session_date having count(*)=$3 order by session_date desc limit 120
      `, [open, sessionDate(at), tickCount])).rows.reverse();
      const consumed = ordersEnabled && open ? new Map((await tx.query<{ symbol: string; used: number }>(
        'select symbol, used::integer from sirax_brvm_simulation.consumption where at=$1', [new Date(at)]
      )).rows.map(row => [row.symbol, row.used])) : new Map<string, number>();
      return {
        kind: 'simulation' as const, now: new Date(at).toISOString(), open,
        composite: clock.state.compositeCents / 100, compositeHistory,
        historyThrough: sessionDate(open ? marketOpenOn(at - 86_400_000, -1) : at),
        quotesAt: new Date(open ? at : at - tickMs).toISOString(),
        equities: aggregate.map(row => ({
          ...row, name: marketCompanies.find(company => company.symbol === row.symbol)?.name ?? row.symbol,
          availableLiquidity: ordersEnabled ? (open ? row.liquidity - (consumed.get(row.symbol) ?? 0) : 0) : undefined,
          change: row.close - clock.state.previousClose[row.symbol],
          changePercent: (row.close / clock.state.previousClose[row.symbol] - 1) * 100
        })),
        history
      };
    });
  }

  return { initialize, advance, read };
}

export type SimulationSnapshot = Awaited<ReturnType<ReturnType<typeof simulationStore>['read']>>;
