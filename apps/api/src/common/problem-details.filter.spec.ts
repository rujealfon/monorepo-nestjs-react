import {
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { AbstractHttpAdapter } from '@nestjs/core';

import { ProblemDetailsFilter } from './problem-details.filter.js';
import {
  VALIDATION_PROBLEM_TYPE,
  ValidationProblemException,
} from './problem-details.js';

interface TestResponse {
  [key: string]: unknown;
}

function setup(headersSent = false) {
  const response: TestResponse = {};
  const reply = vi.fn<(...args: unknown[]) => void>();
  const setHeader = vi.fn<(...args: unknown[]) => void>();
  const end = vi.fn<(...args: unknown[]) => void>();
  const isHeadersSent = vi.fn<() => boolean>(() => headersSent);
  const adapter = {
    reply,
    setHeader,
    end,
    isHeadersSent,
  } as unknown as AbstractHttpAdapter;

  const adapterHost = new HttpAdapterHost();
  adapterHost.httpAdapter = adapter;

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  const filter = new ProblemDetailsFilter(adapterHost);

  return {
    filter,
    host,
    response,
    reply,
    setHeader,
    end,
  };
}

// Invoked through Reflect so oxlint's promise rule does not read
// `filter.catch` as Promise.prototype.catch.
function handle(
  filter: ProblemDetailsFilter,
  exception: unknown,
  host: ArgumentsHost,
) {
  const apply = Reflect.get(filter, 'catch') as (
    exception: unknown,
    host: ArgumentsHost,
  ) => void;
  Reflect.apply(apply, filter, [exception, host]);
}

describe('ProblemDetailsFilter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('replies to an HttpException with Problem Details', () => {
    const { filter, host, response, reply, setHeader } = setup();

    handle(filter, new NotFoundException('Task not found'), host);

    expect(setHeader).toHaveBeenCalledWith(
      response,
      'Content-Type',
      'application/problem+json',
    );
    expect(reply).toHaveBeenCalledWith(
      response,
      {
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: 'Task not found',
      },
      404,
    );
  });

  it('ends the response without replying when headers were already sent', () => {
    const { filter, host, response, reply, end } = setup(true);

    handle(filter, new NotFoundException('Task not found'), host);

    expect(end).toHaveBeenCalledWith(response);
    expect(reply).not.toHaveBeenCalled();
  });

  it('maps string and array exception messages and omits an empty detail', () => {
    const stringCase = setup();
    handle(
      stringCase.filter,
      new HttpException('Custom detail', 400),
      stringCase.host,
    );
    expect(stringCase.reply).toHaveBeenCalledWith(
      stringCase.response,
      {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        detail: 'Custom detail',
      },
      400,
    );

    const arrayCase = setup();
    handle(
      arrayCase.filter,
      new HttpException({ message: ['first', 'second'] }, 400),
      arrayCase.host,
    );
    expect(arrayCase.reply).toHaveBeenCalledWith(
      arrayCase.response,
      {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        detail: 'first; second',
      },
      400,
    );

    const emptyCase = setup();
    handle(
      emptyCase.filter,
      new HttpException({ message: '' }, 400),
      emptyCase.host,
    );
    expect(emptyCase.reply).toHaveBeenCalledWith(
      emptyCase.response,
      {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
      },
      400,
    );

    const noMessageCase = setup();
    handle(
      noMessageCase.filter,
      new HttpException({ custom: 'ignored' }, 400),
      noMessageCase.host,
    );
    expect(noMessageCase.reply).toHaveBeenCalledWith(
      noMessageCase.response,
      {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
      },
      400,
    );
    expect(noMessageCase.reply.mock.calls[0]?.[1]).not.toHaveProperty('detail');
  });

  it('maps a validation failure to the validation type and errors list', () => {
    const { filter, host, response, reply, setHeader } = setup();
    const errors = [{ detail: 'Too small', pointer: '#/name' }];

    handle(filter, new ValidationProblemException(errors), host);

    expect(setHeader).toHaveBeenCalledWith(
      response,
      'Content-Type',
      'application/problem+json',
    );
    expect(reply).toHaveBeenCalledWith(
      response,
      {
        type: VALIDATION_PROBLEM_TYPE,
        title: 'Validation failed',
        status: 400,
        errors,
      },
      400,
    );
  });

  it('answers an unknown error as a 500 without its message and logs its stack', () => {
    const { filter, host, response, reply, setHeader } = setup();
    const error = new Error('connection refused');
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    handle(filter, error, host);

    expect(setHeader).toHaveBeenCalledWith(
      response,
      'Content-Type',
      'application/problem+json',
    );
    expect(reply).toHaveBeenCalledWith(
      response,
      {
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
      },
      500,
    );
    expect(reply.mock.calls[0]?.[1]).not.toHaveProperty('detail');
    expect(logError).toHaveBeenCalledTimes(1);
    const logged = logError.mock.calls[0]?.[0] as Error;
    expect(logged).toBe(error);
    expect(logged.stack).toContain('connection refused');
  });

  it('drops the custom message of a 5xx HttpException and logs its stack', () => {
    const { filter, host, response, reply, setHeader } = setup();
    const error = new InternalServerErrorException('db down');
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    handle(filter, error, host);

    expect(setHeader).toHaveBeenCalledWith(
      response,
      'Content-Type',
      'application/problem+json',
    );
    expect(reply).toHaveBeenCalledWith(
      response,
      {
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
      },
      500,
    );
    expect(reply.mock.calls[0]?.[1]).not.toHaveProperty('detail');
    expect(logError).toHaveBeenCalledTimes(1);
    const logged = logError.mock.calls[0]?.[0] as Error;
    expect(logged).toBe(error);
    expect(logged.stack).toContain('db down');
  });
});
