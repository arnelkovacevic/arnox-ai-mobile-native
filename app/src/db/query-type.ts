// Minimalni oblik upita koji repo koristi (kompatibilan s expo-sqlite i sql.js test adapterom).
export interface DbQuery {
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<{ lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]>;
}
