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
      // Located at the validated value itself: the body (or the named body
      // field), or the parameter.
      details.push(
        issueDetailsFor({ message: OMITTED_ERRORS_DETAIL }, metadata),
      );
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
  const stringPath = issue.path.map(segmentKey).join('.');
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
    parameter: parameterName(metadata, issue.path),
  };
}

// A named parameter (`@Param('id')`, `@Query('page')`) is reported by its
// name. A whole-object query or route schema (`@Query({ schema: z.object(...)
// })`) is reported by the issue's first path segment, the parameter that
// failed; otherwise the metadata type ("query", "param", "custom") is used.
// A custom decorator's value may be built by the server (a current user, say),
// so its field names never reach the body. `data` is a string for Nest's own
// decorators but can be anything a custom decorator passes, so only a string
// is used as the name.
function parameterName(
  metadata: ArgumentMetadata,
  path: ValidationIssue['path'],
): string {
  if (typeof metadata.data === 'string' && metadata.data !== '') {
    return metadata.data;
  }
  const first = path?.[0];
  if (
    first !== undefined &&
    (metadata.type === 'query' || metadata.type === 'param')
  ) {
    return segmentKey(first);
  }
  return metadata.type;
}

// JSON Pointer as a URI fragment (RFC 6901 §6), e.g. "#/name". A named body
// parameter (`@Body('field')`) validates the field's value, so its pointer is
// rooted at "#/field". An issue with no path (a refinement on the whole value)
// points at the root, "#".
function pointerFor(data: unknown, path: ValidationIssue['path']): string {
  const segments: string[] = [];
  if (typeof data === 'string' && data !== '') {
    segments.push(fragmentSegment(data));
  }
  for (const segment of path ?? []) {
    segments.push(fragmentSegment(segmentKey(segment)));
  }
  return segments.length === 0 ? '#' : `#/${segments.join('/')}`;
}

function segmentKey(
  segment: PropertyKey | { readonly key: PropertyKey },
): string {
  return String(typeof segment === 'object' ? segment.key : segment);
}

// RFC 6901: escape "~" before "/" (§4), then percent-encode for the URI
// fragment (§6), so a key such as "first name" or "50%" stays a valid fragment
// that decodes back to the same key (except a lone surrogate, below). "~" is
// unreserved and is left as is.
// A key can come from the client (a `z.record` body), and JSON allows a lone
// surrogate such as "\ud800" that encodeURIComponent throws on, which would
// turn the 400 into a 500; it becomes U+FFFD first, as `toWellFormed()` does
// (not in the ES2023 lib this project targets).
const LONE_SURROGATE = /\p{Surrogate}/gu;
const REPLACEMENT_CHARACTER = String.fromCodePoint(0xfffd);

function fragmentSegment(segment: string): string {
  return encodeURIComponent(
    segment
      .replace(LONE_SURROGATE, REPLACEMENT_CHARACTER)
      .replaceAll('~', '~0')
      .replaceAll('/', '~1'),
  );
}
