// Ulazna tačka za bazu u aplikaciji. Ovo je jedini fajl koji uvozi expo-sqlite.
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { migrateDb } from './migrations';
import { loadSettings } from '@/storage/settings';

export const DATABASE_NAME = 'arnoxai-mob.db';

// Poziva se pri otvaranju baze u SQLiteProvider-u.
export async function onDatabaseInit(db: SQLiteDatabase): Promise<void> {
  await migrateDb(db);
  await loadSettings(db);
}

export { SQLiteProvider, useSQLiteContext };
export type { SQLiteDatabase };
