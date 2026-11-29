// Test adapter: sql.js (SQLite kompajliran u WebAssembly) pod istim interfejsom kao expo-sqlite.
// Koristi se samo u testovima, ne u aplikaciji.
import initSqlJs, { type Database } from 'sql.js';
import type { DbExec } from '@/db/migrations';
import type { DbQuery } from '@/db/query-type';

export interface TestDb extends DbExec, DbQuery {
  raw: Database;
}

export async function openTestDb(): Promise<TestDb> {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();

  const run = async (sql: string, params: (string | number | null)[] = []) => {
    raw.run(sql, params);
    const id = raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0] as number;
    return { lastInsertRowId: id };
  };

  return {
    raw,
    async execAsync(sql: string) {
      raw.exec(sql);
      return undefined;
    },
    async getFirstAsync<T>(sql: string) {
      const res = raw.exec(sql);
      if (res.length === 0 || res[0].values.length === 0) return null;
      const cols = res[0].columns;
      const row = res[0].values[0];
      const obj: Record<string, unknown> = {};
      cols.forEach((c, i) => (obj[c] = row[i]));
      return obj as T;
    },
    runAsync(sql: string, ...params: (string | number | null)[]) {
      return run(sql, params);
    },
    async getAllAsync<T>(sql: string, ...params: (string | number | null)[]) {
      const stmt = raw.prepare(sql);
      stmt.bind(params);
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      stmt.free();
      return out;
    },
  };
}
