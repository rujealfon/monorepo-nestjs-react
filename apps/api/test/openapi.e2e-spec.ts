import type { INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { AppModule } from './../src/app.module.js';
import { isOpenApiEnabled, setupOpenApi } from './../src/openapi.js';

async function createApp(): Promise<INestApplication<App>> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>(
    new NodeAdapter(),
  );
  // As main.ts does.
  if (isOpenApiEnabled(app)) {
    setupOpenApi(app);
  }
  await app.init();
  return app;
}

describe('OpenAPI (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the document, built from the zod schemas', async () => {
    const { body: doc } = await request(app.getHttpServer())
      .get('/openapi.json')
      .expect(200);

    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/tasks', '/tasks/{id}', '/openapi.json']),
    );

    const createBody =
      doc.paths['/tasks'].post.requestBody.content['application/json'].schema;
    expect(createBody.properties.name).toMatchObject({
      type: 'string',
      minLength: 1,
      maxLength: 500,
    });
    expect(createBody.required).toEqual(['name']);
    expect(Object.keys(createBody.properties).sort()).toEqual(['done', 'name']);

    const list =
      doc.paths['/tasks'].get.responses['200'].content['application/json']
        .schema;
    expect(list.type).toBe('array');
    expect(list.items.properties.createdAt).toMatchObject({
      type: 'string',
      format: 'date-time',
    });

    const getOne = doc.paths['/tasks/{id}'].get;
    expect(Object.keys(getOne.responses).sort()).toEqual(['200', '400', '404']);
    expect(getOne.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path' }),
      ]),
    );
    expect(doc.paths['/tasks/{id}'].delete.responses['204']).toBeDefined();

    const patchBody =
      doc.paths['/tasks/{id}'].patch.requestBody.content['application/json']
        .schema;
    expect(patchBody.minProperties).toBe(1);
    expect(patchBody.required).toBeUndefined();
  });

  it('serves the Scalar reference pointing at the document', async () => {
    const res = await request(app.getHttpServer())
      .get('/reference')
      .expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('/openapi.json');
    expect(res.text).toContain('@scalar/api-reference@');
  });

  it('serves the reference only on GET of its exact path', async () => {
    await request(app.getHttpServer()).get('/reference/anything').expect(404);
    await request(app.getHttpServer()).post('/reference').expect(404);
  });
});
