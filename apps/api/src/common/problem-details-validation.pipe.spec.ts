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

  it('escapes and percent-encodes pointer segments', async () => {
    const pipe = new ProblemDetailsValidationPipe();
    const schema = z.object({
      'a/b': z.string(),
      'c~d': z.string(),
      'first name': z.string(),
      '50%': z.string(),
      'é#': z.string(),
    });

    const errors = await validationErrors(pipe, {}, { type: 'body', schema });

    expect(errors.map((issue) => issue.pointer)).toEqual([
      '#/a~1b',
      '#/c~0d',
      '#/first%20name',
      '#/50%25',
      '#/%C3%A9%23',
    ]);
    // A client decoding the fragment (RFC 6901 §6) gets the keys back.
    expect(
      errors.map((issue) =>
        decodeURIComponent(issue.pointer?.slice(2) ?? '')
          .replaceAll('~1', '/')
          .replaceAll('~0', '~'),
      ),
    ).toEqual(['a/b', 'c~d', 'first name', '50%', 'é#']);
  });

  it('answers a client key with a lone surrogate with a 400, not a throw', async () => {
    const pipe = new ProblemDetailsValidationPipe();
    const body: unknown = JSON.parse('{"\\ud800": "x", "😀": "y"}');

    const errors = await validationErrors(pipe, body, {
      type: 'body',
      schema: z.record(z.string(), z.number()),
    });

    expect(errors.map((issue) => issue.pointer)).toEqual([
      '#/%EF%BF%BD',
      '#/%F0%9F%98%80',
    ]);
  });

  it('turns a symbol path segment into a string', async () => {
    const pipe = new ProblemDetailsValidationPipe();
    const key = Symbol('secret');

    const errors = await validationErrors(
      pipe,
      { name: 'ok' },
      {
        type: 'body',
        schema: {
          '~standard': {
            version: 1,
            vendor: 'test',
            validate: () => ({
              issues: [{ message: 'Bad key', path: [{ key }] }],
            }),
          },
        },
      },
    );

    expect(errors).toEqual([
      { detail: 'Bad key', pointer: '#/Symbol(secret)' },
    ]);
  });

  it('names the failing field of a whole-object query schema', async () => {
    const pipe = new ProblemDetailsValidationPipe();

    const errors = await validationErrors(
      pipe,
      { page: 'x', size: '10' },
      {
        type: 'query',
        schema: z.object({ page: z.coerce.number(), size: z.string() }),
      },
    );

    expect(errors).toEqual([{ detail: expect.any(String), parameter: 'page' }]);
  });

  it('falls back to the metadata type for a custom decorator with non-string data', async () => {
    const pipe = new ProblemDetailsValidationPipe({
      validateCustomDecorators: true,
    });

    const errors = await validationErrors(pipe, 'abc', {
      type: 'custom',
      data: { option: true } as unknown as string,
      schema: z.number(),
    });

    expect(errors).toEqual([
      { detail: expect.any(String), parameter: 'custom' },
    ]);

    const objectErrors = await validationErrors(
      pipe,
      { passwordHash: 1 },
      { type: 'custom', schema: z.object({ passwordHash: z.string() }) },
    );

    expect(objectErrors).toEqual([
      { detail: expect.any(String), parameter: 'custom' },
    ]);
  });

  it('caps a named body field errors list with an omitted entry at that field', async () => {
    const pipe = new ProblemDetailsValidationPipe({
      maxErrorMessagesLength: 0,
    });

    const errors = await validationErrors(pipe, [''], {
      type: 'body',
      data: 'items',
      schema: z.array(z.string().min(1)),
    });

    expect(errors).toEqual([
      { detail: 'Further validation errors were omitted', pointer: '#/items' },
    ]);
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
