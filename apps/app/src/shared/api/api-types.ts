// The API's request and response types, generated from its OpenAPI document
// (`pnpm api-types` from the repo root writes `api-schema.gen.ts`). Import API
// types from here, never from the generated file, and never hand-write them.
import type { components } from './api-schema.gen'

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
 * optional, widened or narrowed on either side. Parse functions assert it
 * between what they build and the generated type (see `parseTask`), so an API
 * change fails the type-check there instead of being dropped or thrown at
 * runtime.
 */
export type Exact<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
