import {
  Controller,
  Get,
  HttpException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { AppModule } from './../src/app.module.js';
import { PROBLEM_DETAILS_MEDIA_TYPE } from './../src/common/problem-details.js';

interface ProblemResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: any;
}

function problem(status: number, body: Record<string, unknown> = {}) {
  return (response: ProblemResponse) => {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toBe(PROBLEM_DETAILS_MEDIA_TYPE);
    expect(response.body).toMatchObject({
      type: expect.any(String),
      title: expect.any(String),
      status,
      ...body,
    });
  };
}

@Controller('errors')
class ErrorController {
  @Get('unknown')
  unknown(): never {
    throw new Error('database connection refused');
  }

  @Get('http-500')
  http500(): never {
    throw new InternalServerErrorException('db down');
  }

  @Get('array-message')
  arrayMessage(): never {
    throw new HttpException({ message: ['first', 'second'] }, 400);
  }

  @Get('no-message')
  noMessage(): never {
    throw new HttpException({ custom: 'ignored' }, 400);
  }
}

describe('Problem Details (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ErrorController],
    }).compile();
    app = moduleFixture.createNestApplication<INestApplication<App>>(
      new NodeAdapter(),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers an unknown error as a 500 without its message and logs it', async () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await request(app.getHttpServer())
      .get('/errors/unknown')
      .expect(500)
      .expect(
        problem(500, {
          type: 'about:blank',
          title: 'Internal Server Error',
        }),
      );

    const logged = logError.mock.calls[0]?.[0] as Error;
    expect(logged).toBeInstanceOf(Error);
    expect(logged.message).toBe('database connection refused');
    expect(logged.stack).toContain('database connection refused');
  });

  it('drops the custom message of a 5xx HttpException and logs it', async () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const response = await request(app.getHttpServer())
      .get('/errors/http-500')
      .expect(500)
      .expect(
        problem(500, {
          type: 'about:blank',
          title: 'Internal Server Error',
        }),
      );

    expect(response.body).not.toHaveProperty('detail');
    expect(logError).toHaveBeenCalledTimes(1);
    const logged = logError.mock.calls[0]?.[0] as Error;
    expect(logged.message).toBe('db down');
    expect(logged.stack).toContain('db down');
  });

  it('joins an array exception message into detail', async () => {
    await request(app.getHttpServer())
      .get('/errors/array-message')
      .expect(400)
      .expect(
        problem(400, {
          type: 'about:blank',
          title: 'Bad Request',
          detail: 'first; second',
        }),
      );
  });

  it('omits detail when the exception response has no message', async () => {
    const response = await request(app.getHttpServer())
      .get('/errors/no-message')
      .expect(400)
      .expect(
        problem(400, {
          type: 'about:blank',
          title: 'Bad Request',
        }),
      );

    expect(response.body).not.toHaveProperty('detail');
  });
});
