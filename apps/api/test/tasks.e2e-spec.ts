import { INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

import { AppModule } from './../src/app.module.js';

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
    await request(app.getHttpServer()).get(`/tasks/${id}`).expect(404);
    await request(app.getHttpServer()).delete(`/tasks/${id}`).expect(404);
    await request(app.getHttpServer())
      .patch(`/tasks/${id}`)
      .send({ done: false })
      .expect(404);
  });

  it('rejects an invalid body with 400', async () => {
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: '' })
      .expect(400);
    await request(app.getHttpServer()).post('/tasks').send({}).expect(400);
    await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'A', done: 'yes' })
      .expect(400);
  });

  it('rejects an invalid id with 400', async () => {
    await request(app.getHttpServer()).get('/tasks/abc').expect(400);
    await request(app.getHttpServer()).get('/tasks/0').expect(400);
    await request(app.getHttpServer()).get('/tasks/99999999999').expect(400);
    await request(app.getHttpServer()).get('/tasks/0x10').expect(400);
    await request(app.getHttpServer()).get('/tasks/1e1').expect(400);
  });

  it('rejects an empty patch with 400', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/tasks')
      .send({ name: 'Patch me' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/tasks/${body.id}`)
      .send({})
      .expect(400);
  });
});
