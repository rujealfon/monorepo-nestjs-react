import { BadRequestException } from '@nestjs/common';

export const PROBLEM_DETAILS_MEDIA_TYPE = 'application/problem+json';
export const ABOUT_BLANK_PROBLEM_TYPE = 'about:blank';
export const VALIDATION_PROBLEM_TYPE =
  'https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md';

export type ProblemDetailsIssue =
  | { detail: string; pointer: string }
  | { detail: string; parameter: string };

export interface ProblemDetailsBody {
  type: string;
  title: string;
  status: number;
  detail?: string;
  errors?: ProblemDetailsIssue[];
}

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
