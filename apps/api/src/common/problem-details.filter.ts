import { STATUS_CODES } from 'node:http';

import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import {
  ABOUT_BLANK_PROBLEM_TYPE,
  PROBLEM_DETAILS_MEDIA_TYPE,
  VALIDATION_PROBLEM_TYPE,
  ValidationProblemException,
} from './problem-details.js';
import type { ProblemDetailsBody } from './problem-details.js';

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const response = host.switchToHttp().getResponse();
    const problem = toProblemDetails(exception);

    if (problem.status >= 500) {
      this.logger.error(exception);
    }

    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    httpAdapter.setHeader(response, 'Content-Type', PROBLEM_DETAILS_MEDIA_TYPE);
    httpAdapter.reply(response, problem, problem.status);
  }
}

function toProblemDetails(exception: unknown): ProblemDetailsBody {
  if (exception instanceof ValidationProblemException) {
    return {
      type: VALIDATION_PROBLEM_TYPE,
      title: 'Validation failed',
      status: exception.getStatus(),
      errors: exception.errors,
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status >= 500) {
      return {
        type: ABOUT_BLANK_PROBLEM_TYPE,
        title: titleFor(status),
        status,
      };
    }
    const detail = detailFor(exception);
    return {
      type: ABOUT_BLANK_PROBLEM_TYPE,
      title: titleFor(status),
      status,
      ...(detail === undefined ? {} : { detail }),
    };
  }

  return {
    type: ABOUT_BLANK_PROBLEM_TYPE,
    title: titleFor(500),
    status: 500,
  };
}

function titleFor(status: number): string {
  return (
    STATUS_CODES[status] ?? (status >= 500 ? 'Internal Server Error' : 'Error')
  );
}

function detailFor(exception: HttpException): string | undefined {
  const response = exception.getResponse();
  if (typeof response === 'string') {
    return nonEmpty(response);
  }
  if (typeof response === 'object' && response !== null) {
    const { message } = response as { message?: unknown };
    if (typeof message === 'string') {
      return nonEmpty(message);
    }
    if (Array.isArray(message)) {
      return nonEmpty(message.map(String).join('; '));
    }
  }
  return undefined;
}

function nonEmpty(text: string): string | undefined {
  return text === '' ? undefined : text;
}
