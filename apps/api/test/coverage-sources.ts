// The sources both the unit and the e2e coverage reports measure, so the two
// reports cover the same files. Listing them reports untested files as 0%
// instead of omitting them. Entry points that only start a process are left out.
export const coverageSources = {
  include: ['src/**/*.ts'],
  exclude: [
    '**/*.spec.ts',
    'src/main.ts',
    'src/database/migrate.ts',
    'src/scripts/**',
  ],
};
