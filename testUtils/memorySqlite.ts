/** Stands in for expo-sqlite in tests, running the real SQL on an in-memory database. */
export const createSqliteMock = () => {
  const { DatabaseSync } = jest.requireActual('node:sqlite');
  const raw = new DatabaseSync(':memory:');
  // node:sqlite's errors come from outside Jest, so they fail the app's `instanceof Error` checks
  const run = (...args: Parameters<typeof execute>) => {
    try {
      return execute(...args);
    } catch (error) {
      throw new Error((error as Error).message);
    }
  };
  const execute = (sql: string, params: unknown[], asArrays: boolean) => {
    const statement = raw.prepare(sql);
    if (asArrays) statement.setReturnArrays(true);
    if (statement.columns().length) {
      const rows = statement.all(...params);
      return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null, changes: 0 };
    }
    const result = statement.run(...params);
    return { changes: result.changes, lastInsertRowId: result.lastInsertRowid, getAllSync: () => [], getFirstSync: () => null };
  };
  const sqlite = {
    execSync: (sql: string) => raw.exec(sql),
    prepareSync: (sql: string) => ({
      executeSync: (params: unknown[]) => run(sql, params, false),
      executeForRawResultSync: (params: unknown[]) => run(sql, params, true),
    }),
  };
  return { openDatabaseSync: () => sqlite, useSQLiteContext: () => sqlite, addDatabaseChangeListener: jest.fn() };
};
