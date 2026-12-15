import postgres from 'npm:postgres@3.4.8';
import type { Database, Query, SimulationTimings } from './store.ts';

type Role = 'sirax_sim_market_reader' | 'sirax_sim_orders_gateway' | 'sirax_sim_orders_worker' | 'sirax_brvm_admin_edge' | 'sirax_sim_admin_gateway';

export function connectLocal(recipeUrl: string) {
  const target = new URL(recipeUrl);
  if (!['postgresql:', 'postgres:'].includes(target.protocol) || target.hostname !== '127.0.0.1' ||
    !/^\/sirax_sim_recipe_[a-z0-9_]+$/.test(target.pathname) || !target.port || target.search || target.hash) {
    throw new Error('The simulation requires an isolated loopback database.');
  }
  return connect(recipeUrl, false);
}

export function connectHosted(url: string, login: string, rootCertificate?: string) {
  const target = new URL(url);
  const direct = target.hostname === 'db.ntonjvdvgrmqbzlcrlqy.supabase.co' &&
    decodeURIComponent(target.username) === login && target.port === '5432';
  const pooled = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(target.hostname) &&
    decodeURIComponent(target.username) === login + '.ntonjvdvgrmqbzlcrlqy' && target.port === '6543';
  if (!['postgresql:', 'postgres:'].includes(target.protocol) || (!direct && !pooled) ||
      target.pathname !== '/postgres' || !target.password || target.search || target.hash) {
    throw new Error('Invalid hosted simulation database configuration.');
  }
  return connect(url, true, rootCertificate ? verifiedDatabaseTls(target.hostname, rootCertificate) : undefined);
}

export function verifiedDatabaseTls(hostname: string, rootCertificate: string) {
  return { rejectUnauthorized: true, servername: hostname, ca: rootCertificate };
}

function connect(url: string, hosted: boolean, tls?: ReturnType<typeof verifiedDatabaseTls>) {
  const sql = postgres(url, { max: hosted ? 1 : 5, prepare: false, connect_timeout: 5,
    idle_timeout: 10, ssl: hosted ? tls ?? { rejectUnauthorized: true } : false, onnotice: () => {} });
  type Connection = typeof sql | postgres.TransactionSql;
  const adapter = (connection: Connection): Query => ({
    async query<T>(statement: string, params: unknown[] = []) {
      const rows = await connection.unsafe(statement, params as postgres.ParameterOrJSON<never>[]);
      return { rows: Array.from(rows) as T[] };
    }
  });
  function as(role: Role, readOnly = false): Database {
    async function transaction<T>(work: (tx: Query) => Promise<T>, timings?: SimulationTimings): Promise<T> {
      const started = performance.now();
      const result = await sql.begin(readOnly ? 'isolation level repeatable read read only' : '', async connection => {
        if (timings) timings.marketConnection = performance.now() - started;
        const tx = adapter(connection);
        const roleStarted = performance.now();
        if (readOnly) {
          // Short market reads must not spend their SQL deadline compiling an estimated expensive plan.
          await tx.query("select set_config('role',$1,true),set_config('statement_timeout','3500ms',true),set_config('jit','off',true)", [role]);
        } else await tx.query('set local role ' + role);
        if (timings) timings.marketRole = performance.now() - roleStarted;
        return await work(tx);
      }) as T;
      if (timings) timings.marketTransaction = performance.now() - started;
      return result;
    }
    return { transaction, query: (statement, params) => transaction(tx => tx.query(statement, params)) };
  }
  return { as, close: () => sql.end() };
}
