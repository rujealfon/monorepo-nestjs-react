import type { ArgumentMetadata } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ProblemDetailsValidationPipe } from './problem-details-validation.pipe.js';
import { ValidationProblemException } from './problem-details.js';
import type { ProblemDetailsIssue } from './problem-details.js';

async function validationErrors(
  pipe: ProblemDetailsValidationPipe,
  value: unknown,
  metadata: ArgumentMetadata,
): Promise<ProblemDetailsIssue[]> {
  const error = await pipe.transform(value, metadata).then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ValidationProblemException);
  return (error as ValidationProblemException).errors;
}

describe('ProblemDetailsValidationPipe', () => {
  it('points a body issue at its path, including a named body field', async () => {
    const pipe = new ProblemDetailsValidationPipe();
    const schema = z.object({ name: z.string().min(1) });

    const bodyErrors = await validationErrors(
      pipe,
      { name: '' },
      { type: 'body', schema },
    );
    expect(bodyErrors).toEqual([
      { detail: expect.any(String), pointer: '#/name' },
    ]);

    const namedBodyErrors = await validationErrors(
      pipe,
      { name: '' },
      { type: 'body', data: 'field', schema },
    );
    expect(namedBodyErrors).toEqual([
      { detail: expect.any(String), pointer: '#/field/name' },
    ]);

    const rootErrors = await validationErrors(
      pipe,
      { name: 'ok' },
      {
        type: 'body',
        data: 'field',
        schema: z.object({ name: z.string() }).refine(() => false, 'Bad body'),
      },
    );
    expect(rootErrors).toEqual([{ detail: 'Bad body', pointer: '#/field' }]);
  });

  it('reports a route parameter failure by its parameter name', async () => {
    const pipe = new ProblemDetailsValidationPipe();

    const errors = await validationErrors(pipe, 'abc', {
      type: 'param',
      data: 'id',
      schema: z.number(),
    });

    expect(errors).toEqual([{ detail: expect.any(String), parameter: 'id' }]);
  });

  it('caps a body errors list and appends an omitted entry', async () => {
    const pipe = new ProblemDetailsValidationPipe({
      maxErrorMessagesLength: 10,
    });

    const errors = await validationErrors(pipe, ['', '', ''], {
      type: 'body',
      schema: z.array(z.string().min(1)),
    });

    expect(errors).toEqual([
      { detail: expect.any(String), pointer: '#/0' },
      { detail: 'Further validation errors were omitted', pointer: '#' },
    ]);
  });

  it('caps a parameter error list with an omitted entry for the same parameter', async () => {
    const pipe = new ProblemDetailsValidationPipe({
      maxErrorMessagesLength: 0,
    });

    const errors = await validationErrors(pipe, 'abc', {
      type: 'param',
      data: 'id',
      schema: z.number(),
    });

    expect(errors).toEqual([
      {
        detail: 'Further validation errors were omitted',
        parameter: 'id',
      },
    ]);
  });
});
