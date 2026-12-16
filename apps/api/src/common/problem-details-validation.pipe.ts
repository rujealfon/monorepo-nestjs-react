import {
  Injectable,
  Optional,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import type {
  ArgumentMetadata,
  StandardSchemaValidationPipeOptions,
} from '@nestjs/common';

import { ValidationProblemException } from './problem-details.js';
import type { ProblemDetailsIssue } from './problem-details.js';

/**
 * The base pipe's options except the two that change the thrown exception:
 * this pipe always throws a 400 ValidationProblemException so the filter can
 * answer with Problem Details.
 */
export type ProblemDetailsValidationPipeOptions = Omit<
  StandardSchemaValidationPipeOptions,
  'exceptionFactory' | 'errorHttpStatusCode'
>;

interface ValidationIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
}

const OMITTED_ERRORS_DETAIL = 'Further validation errors were omitted';

/**
 * StandardSchemaValidationPipe, but a failure throws a
 * ValidationProblemException carrying the issues and whether the parameter was
 * a body or a route parameter, so the global filter can answer with Problem
 * Details `errors` entries (`pointer` or `parameter`).
 */
@Injectable()
export class ProblemDetailsValidationPipe extends StandardSchemaValidationPipe {
  constructor(@Optional() options?: ProblemDetailsValidationPipeOptions) {
    super(options);
  }

  override async transform<T = any>(
    value: T,
    metadata: ArgumentMetadata,
  ): Promise<T> {
    const { schema } = metadata;
    if (!schema || !this.toValidate(metadata)) {
      return value;
    }
    this.stripProtoKeys(value);
    const result = await this.validate<T>(value, schema, this.validateOptions);
    if (result.issues) {
      throw new ValidationProblemException(
        issueDetails(result.issues, metadata, this.maxErrorMessagesLength),
      );
    }
    return this.isTransformEnabled ? result.value : value;
  }
}

// Mirrors the base pipe's formatIssueMessages cap: issues after the first
// maxErrorMessagesLength characters (counting the path that comes with each
// message) are left out, with a final entry saying so.
function issueDetails(
  issues: readonly ValidationIssue[],
  metadata: ArgumentMetadata,
  maxErrorMessagesLength: number,
): ProblemDetailsIssue[] {
  const details: ProblemDetailsIssue[] = [];
  let remainingLength = maxErrorMessagesLength;
  for (const issue of issues) {
    if (remainingLength <= 0) {
      if (metadata.type === 'body') {
        details.push({ detail: OMITTED_ERRORS_DETAIL, pointer: '#' });
      } else {
        details.push({
          detail: OMITTED_ERRORS_DETAIL,
          parameter: parameterName(metadata),
        });
      }
      break;
    }
    remainingLength -= formattedIssueLength(issue);
    details.push(issueDetailsFor(issue, metadata));
  }
  return details;
}

function formattedIssueLength(issue: ValidationIssue): number {
  if (!issue.path?.length) {
    return String(issue.message).length;
  }
  const stringPath = issue.path
    .map((segment) =>
      String(typeof segment === 'object' ? segment.key : segment),
    )
    .join('.');
  return `${stringPath}: ${issue.message}`.length;
}

function issueDetailsFor(
  issue: ValidationIssue,
  metadata: ArgumentMetadata,
): ProblemDetailsIssue {
  if (metadata.type === 'body') {
    return {
      detail: issue.message,
      pointer: pointerFor(metadata.data, issue.path),
    };
  }
  return {
    detail: issue.message,
    parameter: parameterName(metadata),
  };
}

function parameterName(metadata: ArgumentMetadata): string {
  return metadata.data ?? metadata.type;
}

// JSON Pointer as a URI fragment (RFC 6901 §6), e.g. "#/name". A named body
// parameter (`@Body('field')`) validates the field's value, so its pointer is
// rooted at "#/field". An issue with no path (a refinement on the whole value)
// points at the root, "#".
function pointerFor(
  data: string | undefined,
  path: ValidationIssue['path'],
): string {
  const segments: string[] = [];
  if (data) {
    segments.push(escapePointerSegment(data));
  }
  for (const segment of path ?? []) {
    const key = typeof segment === 'object' ? segment.key : segment;
    segments.push(escapePointerSegment(String(key)));
  }
  return segments.length === 0 ? '#' : `#/${segments.join('/')}`;
}

function escapePointerSegment(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}
