import { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { AppModule } from './../src/app.module.js';
import { VALIDATION_PROBLEM_TYPE } from './../src/common/problem-details.js';
import type { Database } from './../src/database/database.js';
import { tasks } from './../src/tasks/tasks.schema.js';
import { problem } from './problem-details.helper.js';
import type { ProblemResponse } from './problem-details.helper.js';

function validationErrors(entries: Record<string, unknown>[]) {
  return (response: ProblemResponse) => {
    expect(response.body.errors).toEqual(
      expect.arrayContaining(
        entries.map((entry) => expect.objectContaining(entry)),
      ),
    );
  };
}

function validationProblem(errors: Record<string, unknown>[]) {
  return (response: ProblemResponse) => {
    problem(400, {
      type: VALIDATION_PROBLEM_TYPE,
      title: 'Validation failed',
    })(response);
    validationErrors(errors)(response);
  };
}

const notFound = problem(404, {
  type: 'about:blank',
  title: 'Not Found',
  detail: 'Task not found',
});

describe('Tasks (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication(new NodeAdapter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates, reads, lists, updates and deletes a task', async () => {
    const created = await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: '  Write docs  ', id: 999 })
      .expect(201);
    expect(created.body).toMatchObject({ name: 'Write docs', done: false });
    expect(created.body.id).not.toBe(999);
    const id: number = created.body.id;

    await request(app.getHttpServer())
      .get(`/tasks/${id}`)
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({ id, name: 'Write docs' }),
      );

    const list = await request(app.getHttpServer()).get('/tasks').expect(200);
    expect(list.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );

    const patched = await request(app.getHttpServer())
      .patch(`/tasks/${id}`)
      .send({ done: true })
      .expect(200);
    expect(patched.body).toMatchObject({ id, name: 'Write docs', done: true });
    expect(new Date(patched.body.updatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(created.body.updatedAt).getTime(),
    );

    await request(app.getHttpServer()).delete(`/tasks/${id}`).expect(204);
    await request(app.getHttpServer())
      .get(`/tasks/${id}`)
      .expect(404)
      .expect(notFound);
    await request(app.getHttpServer())
      .delete(`/tasks/${id}`)
      .expect(404)
      .expect(notFound);
    await request(app.getHttpServer())
      .patch(`/tasks/${id}`)
      .send({ done: false })
      .expect(404)
      .expect(notFound);
  });

  it('rejects an invalid body with 400', async () => {
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: '' })
      .expect(400)
      .expect(
        validationProblem([{ detail: expect.any(String), pointer: '#/name' }]),
      );
    await request(app.getHttpServer())
      .post('/tasks')
      .send({})
      .expect(400)
      .expect(
        validationProblem([{ detail: expect.any(String), pointer: '#/name' }]),
      );
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'A', done: 'yes' })
      .expect(400)
      .expect(
        validationProblem([{ detail: expect.any(String), pointer: '#/done' }]),
      );
  });

  it('rejects a name with a NUL character, which Postgres cannot store', async () => {
    const nameError = validationProblem([
      { detail: expect.any(String), pointer: '#/name' },
    ]);
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'a\u0000b' })
      .expect(400)
      .expect(nameError);

    const { body } = await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'Rename me' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/tasks/${body.id}`)
      .send({ name: 'a\u0000b' })
      .expect(400)
      .expect(nameError);
  });

  it('rejects an invalid id with 400', async () => {
    for (const id of ['abc', '0', '9007199254740992', '0x10', '1e1']) {
      await request(app.getHttpServer())
        .get(`/tasks/${id}`)
        .expect(400)
        .expect(
          validationProblem([{ detail: expect.any(String), parameter: 'id' }]),
        );
    }
  });

  it('looks up ids past the 32-bit range instead of rejecting them', async () => {
    for (const id of ['2147483648', '9007199254740991']) {
      await request(app.getHttpServer())
        .get(`/tasks/${id}`)
        .expect(404)
        .expect(notFound);
    }
  });

  it('enforces the name length in the database, not only in the API', async () => {
    const db = app.get<Database>(getDrizzleToken());
    for (const name of ['', '   ', 'x'.repeat(501)]) {
      await expect(db.insert(tasks).values({ name })).rejects.toMatchObject({
        cause: { constraint: 'tasks_name_length' },
      });
    }
  });

  it('rejects an empty patch with 400', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'Patch me' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/tasks/${body.id}`)
      .send({})
      .expect(400)
      .expect(
        validationProblem([{ detail: expect.any(String), pointer: '#' }]),
      );
  });

  it('answers an unknown route with 404 Problem Details', async () => {
    await request(app.getHttpServer())
      .get('/does-not-exist')
      .expect(404)
      .expect(
        problem(404, {
          type: 'about:blank',
          title: 'Not Found',
          detail: 'Cannot GET /does-not-exist',
        }),
      );
  });

  it('answers malformed JSON with 400 Problem Details', async () => {
    await request(app.getHttpServer())
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400)
      .expect(
        problem(400, {
          type: 'about:blank',
          title: 'Bad Request',
          detail: expect.any(String),
        }),
      );
  });

  it('answers a body over the size limit with 413 Problem Details', async () => {
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'x'.repeat(101 * 1024) })
      .expect(413)
      .expect(
        problem(413, {
          type: 'about:blank',
          title: 'Payload Too Large',
          detail: expect.any(String),
        }),
      );
  });
});
