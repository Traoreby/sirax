import postgres from 'npm:postgres@3.4.8';
import type { Database, Query } from './store.ts';

type Role = 'sirax_sim_market_reader' | 'sirax_sim_orders_gateway' | 'sirax_sim_orders_worker' | 'sirax_brvm_admin_edge';

export function connectLocal(recipeUrl: string) {
  const target = new URL(recipeUrl);
  if (!['postgresql:', 'postgres:'].includes(target.protocol) || target.hostname !== '127.0.0.1' ||
    !/^\/sirax_sim_recipe_[a-z0-9_]+$/.test(target.pathname) || !target.port || target.search || target.hash) {
    throw new Error('The simulation requires an isolated loopback database.');
  }
  const sql = postgres(recipeUrl, { max: 5, prepare: false, connect_timeout: 5 });
  type Connection = typeof sql | postgres.TransactionSql;
  const adapter = (connection: Connection): Query => ({
    async query<T>(statement: string, params: unknown[] = []) {
      const rows = await connection.unsafe(statement, params as postgres.ParameterOrJSON<never>[]);
      return { rows: Array.from(rows) as T[] };
    }
  });
  function as(role: Role, readOnly = false): Database {
    async function transaction<T>(work: (tx: Query) => Promise<T>): Promise<T> {
      return await sql.begin(readOnly ? 'isolation level repeatable read read only' : '', async connection => {
        const tx = adapter(connection);
        await tx.query('set local role ' + role);
        return await work(tx);
      }) as T;
    }
    return { transaction, query: (statement, params) => transaction(tx => tx.query(statement, params)) };
  }
  return { as, close: () => sql.end() };
}
