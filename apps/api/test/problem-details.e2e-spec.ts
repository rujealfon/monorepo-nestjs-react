import {
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  Logger,
  Post,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { z } from 'zod';

import { AppModule } from './../src/app.module.js';
import { VALIDATION_PROBLEM_TYPE } from './../src/common/problem-details.js';
import { problem } from './problem-details.helper.js';

const namedBodySchema = z.object({ name: z.string().min(1) });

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

  @Post('named-body')
  namedBody(
    @Body('task', { schema: namedBodySchema }) task: { name: string },
  ): { name: string } {
    return task;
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

  it('roots a named body parameter pointer at the field name', async () => {
    await request(app.getHttpServer())
      .post('/errors/named-body')
      .send({ task: { name: '' } })
      .expect(400)
      .expect((response) => {
        problem(400, {
          type: VALIDATION_PROBLEM_TYPE,
          title: 'Validation failed',
        })(response);
        expect(response.body.errors).toEqual([
          { detail: expect.any(String), pointer: '#/task/name' },
        ]);
      });
  });
});
