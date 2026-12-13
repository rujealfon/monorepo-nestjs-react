import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

// The type injected with @InjectDrizzle(). When relations are added with
// defineRelations(), pass them here: NodePgDatabase<typeof relations>.
export type Database = NodePgDatabase;
