// The API's request and response types, generated from its OpenAPI document
// (`pnpm api-types` from the repo root writes the `*.gen.ts` files). Import API
// types and schemas from here, never from the generated files, and never
// hand-write them.
import type * as z from 'zod/mini'

import type { components } from './api-schema.gen'
import {
  zError as generatedZError,
  zTask as generatedZTask,
} from './zod-schemas/zod.gen'

type Schemas = components['schemas']

/** A task as the API sends it; timestamps are ISO 8601 strings. */
export type Task = Schemas['Task']
/** The body of `POST /tasks`. */
export type CreateTask = Schemas['CreateTask']
/** The body of `PATCH /tasks/{id}`: at least one field. */
export type UpdateTask = Schemas['UpdateTask']
/** The body of the API's error responses (400, 404). */
export type ApiErrorBody = Schemas['Error']

/**
 * `true` only when A and B are the same type: no field added, removed, made
 * optional, widened or narrowed on either side.
 */
export type Exact<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false

/**
 * A generated schema, only when it infers exactly the generated type: an API
 * change that the schema generator misses fails the type-check at the export
 * below instead of being dropped or thrown at runtime.
 */
type ExactSchema<TSchema extends z.ZodMiniType, T> =
  Exact<z.infer<TSchema>, T> extends true ? TSchema : never

/**
 * Runtime check for a task response; unknown fields are stripped. It parses
 * with `zTask.parse` and checks `Task` matches the schema.
 */
export const zTask: ExactSchema<typeof generatedZTask, Task> = generatedZTask

/**
 * Runtime check for an error response; unknown fields are stripped. It parses
 * with `zError.parse` and checks `ApiErrorBody` matches the schema.
 */
export const zError: ExactSchema<typeof generatedZError, ApiErrorBody> =
  generatedZError
