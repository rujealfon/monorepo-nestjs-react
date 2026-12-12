import { DataSource } from 'typeorm';

import { postgresOptions } from './database/database-options.js';

// Entry point for the TypeORM CLI, run against the build output
// (`pnpm migration:run` etc.). Not imported by the Nest app.
const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set: copy .env.example to .env');
}

export default new DataSource({
  ...postgresOptions(url),
  entities: [`${import.meta.dirname}/**/*.entity.js`],
});
