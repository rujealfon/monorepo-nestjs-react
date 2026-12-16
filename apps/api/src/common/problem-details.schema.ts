import { z } from 'zod';

import {
  ABOUT_BLANK_PROBLEM_TYPE,
  VALIDATION_PROBLEM_TYPE,
} from './problem-details.js';

// One object with optional location members, not a union of the two shapes:
// an entry the API locates some other way later (a header, say) must still
// parse in old clients that ignore unknown members (as the app does), as an
// unknown `type` does.
const validationProblemIssueSchema = z.object({
  detail: z.string(),
  pointer: z.string().optional().meta({
    description:
      'For a request body field: a JSON Pointer into the body as a URI fragment, e.g. "#/name".',
  }),
  parameter: z.string().optional().meta({
    description: 'For a route or query parameter: its name, e.g. "id".',
  }),
});

export type ProblemDetailsIssue = z.infer<typeof validationProblemIssueSchema>;

// RFC 9457 Problem Details, sent as application/problem+json. Error bodies use
// this schema in the OpenAPI document and the app parses them with the
// generated Zod schema.
export const problemDetailsSchema = z
  .object({
    type: z.string().meta({
      description:
        `A URI identifying the problem type. Plain HTTP errors use ` +
        `"${ABOUT_BLANK_PROBLEM_TYPE}" and validation failures use ` +
        `"${VALIDATION_PROBLEM_TYPE}".`,
    }),
    title: z
      .string()
      .meta({ description: 'A short summary of the problem type.' }),
    status: z.number().int().meta({ description: 'The HTTP status code.' }),
    detail: z.string().optional().meta({
      description:
        'A human-readable explanation specific to this occurrence. Absent on 5xx responses.',
    }),
    errors: z.array(validationProblemIssueSchema).optional().meta({
      description:
        'Validation failures: one entry per issue, with `detail` and either a `pointer` into the body or a `parameter` name. Show the `detail` of every entry, and ignore a location member you do not recognize.',
    }),
  })
  .meta({ id: 'ProblemDetails' });

export type ProblemDetailsBody = z.infer<typeof problemDetailsSchema>;
