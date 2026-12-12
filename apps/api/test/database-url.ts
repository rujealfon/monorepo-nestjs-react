// The e2e suite's database. Global setup drops and recreates it on every run,
// so it must never point at data you want to keep.
export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://app:app@localhost:5432/app_test';
