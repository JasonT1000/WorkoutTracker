import { DATABASE_NAME } from '@/helperFiles/constants';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

const expoDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });
// SQLite leaves foreign keys off per connection, so ON DELETE CASCADE / SET NULL need this.
expoDb.execSync('PRAGMA foreign_keys = ON;');
export const db = drizzle(expoDb);