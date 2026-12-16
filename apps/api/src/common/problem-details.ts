import { BadRequestException } from '@nestjs/common';

// Type-only imports: the schema imports the constants below, so a runtime
// import back from the schema would create a cycle.
import type { ProblemDetailsIssue } from './problem-details.schema.js';

export type {
  ProblemDetailsBody,
  ProblemDetailsIssue,
} from './problem-details.schema.js';

export const PROBLEM_DETAILS_MEDIA_TYPE = 'application/problem+json';
export const ABOUT_BLANK_PROBLEM_TYPE = 'about:blank';
export const VALIDATION_PROBLEM_TYPE =
  'https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md';

/**
 * A 400 thrown by the validation pipe when a request body or route parameter
 * fails its Standard Schema. The filter turns it into a Problem Details body
 * with the validation type and `errors` extension.
 */
export class ValidationProblemException extends BadRequestException {
  constructor(readonly errors: ProblemDetailsIssue[]) {
    super('Validation failed');
  }
}
