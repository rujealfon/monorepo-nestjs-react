import type { DataSourceOptions } from 'typeorm';

// Shared by the Nest app (app.module.ts) and the TypeORM CLI (data-source.ts),
// so both connect and find migrations the same way. Migrations are loaded from
// the compiled output next to this file (dist/database/migrations/*.js).
export function postgresOptions(url: string) {
  return {
    type: 'postgres',
    url,
    synchronize: false,
    migrations: [`${import.meta.dirname}/migrations/*.js`],
  } satisfies DataSourceOptions;
}
