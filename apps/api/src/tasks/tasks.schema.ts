import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from 'drizzle-orm/zod';
import { z } from 'zod';

// The table is the single source of truth: the migration is generated from it
// and the request schemas below are derived from it.
export const tasks = pgTable(
  'tasks',
  {
    // `bigint` so the id never runs out; mode 'number' keeps it a JS number,
    // exact up to Number.MAX_SAFE_INTEGER (2^53 - 1).
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    done: boolean().notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      // The database's clock, like the defaults: not the app server's.
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    // A backstop for writes that skip the API (scripts, psql, Studio). It is
    // looser than the `name` refinement below: btrim() strips only spaces and
    // char_length() counts code points, not UTF-16 units. Anything the API
    // accepts also passes it.
    check(
      'tasks_name_length',
      sql`char_length(btrim(${t.name})) between 1 and 500`,
    ),
  ],
);

export type Task = typeof tasks.$inferSelect;

const refinements = {
  name: (schema: z.ZodString) =>
    schema
      .trim()
      .min(1)
      .max(500)
      // Postgres `text` cannot store it: the query would fail with a 500.
      .refine((name) => !name.includes('\u0000'), {
        message: 'Must not contain a NUL character',
      })
      .meta({
        description:
          'Trimmed before the length check, so it cannot be blank. Must not contain a NUL character (U+0000).',
      }),
};

// Columns the database sets, so a client must not send them. `id` is
// GENERATED ALWAYS, which the insert and update schemas already leave out.
const serverManaged = { createdAt: true, updatedAt: true } as const;

// A task as the API sends it: JSON carries the timestamps as ISO strings.
export const taskResponseSchema = createSelectSchema(tasks, {
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).meta({ id: 'Task' });

export const insertTaskSchema = createInsertSchema(tasks, refinements)
  .omit(serverManaged)
  .meta({ id: 'CreateTask' });
export type InsertTask = z.infer<typeof insertTaskSchema>;

export const patchTaskSchema = createUpdateSchema(tasks, refinements)
  .omit(serverManaged)
  // An empty patch would only bump updated_at.
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'Send at least one field to update',
  })
  // The refine above doesn't reach the OpenAPI document; this does.
  .meta({ id: 'UpdateTask', minProperties: 1 });
export type PatchTask = z.infer<typeof patchTaskSchema>;
