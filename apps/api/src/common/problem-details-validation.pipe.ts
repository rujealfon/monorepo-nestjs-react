import { Injectable, StandardSchemaValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';

import { ValidationProblemException } from './problem-details.js';
import type { ProblemDetailsIssue } from './problem-details.js';

interface ValidationIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
}

/**
 * StandardSchemaValidationPipe, but a failure throws a
 * ValidationProblemException carrying the issues and whether the parameter was
 * a body or a route parameter, so the global filter can answer with Problem
 * Details `errors` entries (`pointer` or `parameter`).
 */
@Injectable()
export class ProblemDetailsValidationPipe extends StandardSchemaValidationPipe {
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
        result.issues.map((issue) => issueDetails(issue, metadata)),
      );
    }
    return this.isTransformEnabled ? result.value : value;
  }
}

function issueDetails(
  issue: ValidationIssue,
  metadata: ArgumentMetadata,
): ProblemDetailsIssue {
  if (metadata.type === 'body') {
    return { detail: issue.message, pointer: pointerFor(issue.path) };
  }
  return {
    detail: issue.message,
    parameter: metadata.data ?? metadata.type,
  };
}

// JSON Pointer as a URI fragment (RFC 6901 §6), e.g. "#/name". An issue with
// no path (a refinement on the whole body) points at the root, "#".
function pointerFor(path: ValidationIssue['path']): string {
  if (!path?.length) {
    return '#';
  }
  const segments = path.map((segment) => {
    const key = typeof segment === 'object' ? segment.key : segment;
    return String(key).replaceAll('~', '~0').replaceAll('/', '~1');
  });
  return `#/${segments.join('/')}`;
}
