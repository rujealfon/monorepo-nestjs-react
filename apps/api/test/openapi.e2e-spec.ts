import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

import type { INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { AppModule } from './../src/app.module.js';
import { VALIDATION_PROBLEM_TYPE } from './../src/common/problem-details.js';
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

    // Named schemas (`.meta({ id })`) are components, referenced with $ref.
    const ref = (schema: { $ref?: string }) =>
      schema.$ref?.startsWith('#/components/schemas/')
        ? doc.components.schemas[schema.$ref.split('/').pop()!]
        : schema;
    const bodyOf = (op: any) =>
      ref(op.requestBody.content['application/json'].schema);
    expect(Object.keys(doc.components.schemas)).toEqual(
      expect.arrayContaining([
        'CreateTask',
        'ProblemDetails',
        'Task',
        'UpdateTask',
      ]),
    );
    const problemDetails = doc.components.schemas.ProblemDetails;
    expect(problemDetails.properties.type).toMatchObject({ type: 'string' });
    expect(problemDetails.properties.type.enum).toBeUndefined();
    expect(problemDetails.properties.type.const).toBeUndefined();
    expect(problemDetails.properties.type.description).toContain(
      VALIDATION_PROBLEM_TYPE,
    );

    const createBody = bodyOf(doc.paths['/tasks'].post);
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
    expect(ref(list.items).properties.createdAt).toMatchObject({
      type: 'string',
      format: 'date-time',
    });

    const getOne = doc.paths['/tasks/{id}'].get;
    expect(Object.keys(getOne.responses).sort()).toEqual(['200', '400', '404']);
    expect(Object.keys(getOne.responses['400'].content)).toEqual([
      'application/problem+json',
    ]);
    expect(
      getOne.responses['400'].content['application/problem+json'].schema,
    ).toEqual({ $ref: '#/components/schemas/ProblemDetails' });
    expect(Object.keys(getOne.responses['404'].content)).toEqual([
      'application/problem+json',
    ]);
    expect(getOne.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path' }),
      ]),
    );
    expect(doc.paths['/tasks/{id}'].delete.responses['204']).toBeDefined();

    const patchBody = bodyOf(doc.paths['/tasks/{id}'].patch);
    expect(patchBody.minProperties).toBe(1);
    expect(patchBody.required).toBeUndefined();
  });

  // The React app imports API types by schema name, so every JSON body must
  // be a named schema (`.meta({ id })`), not an inline one.
  it('names every request and response body schema', async () => {
    const { body: doc } = await request(app.getHttpServer())
      .get('/openapi.json')
      .expect(200);
    const inline: string[] = [];
    for (const [path, ops] of Object.entries<any>(doc.paths)) {
      if (path === '/openapi.json') continue;
      for (const [method, op] of Object.entries<any>(ops)) {
        const bodies = [
          ['request', op.requestBody],
          ...Object.entries<any>(op.responses ?? {}),
        ];
        for (const [where, body] of bodies) {
          for (const [mediaType, media] of Object.entries<any>(
            body?.content ?? {},
          )) {
            const schema = media?.schema;
            if (schema && !(schema.$ref ?? schema.items?.$ref)) {
              inline.push(
                `${method.toUpperCase()} ${path} ${where} ${mediaType}`,
              );
            }
          }
        }
      }
    }
    expect(inline).toEqual([]);
  });

  // Error responses are declared by hand on each route, so a forgotten one
  // would otherwise reach openapi.json unnoticed.
  it('documents the error responses every route can give', async () => {
    const { body: doc } = await request(app.getHttpServer())
      .get('/openapi.json')
      .expect(200);
    const problemContent = {
      'application/problem+json': {
        schema: { $ref: '#/components/schemas/ProblemDetails' },
      },
    };
    const checked: string[] = [];
    const missing: string[] = [];
    for (const [path, ops] of Object.entries<any>(doc.paths)) {
      for (const [method, op] of Object.entries<any>(ops)) {
        const expected: string[] = [];
        // Params and bodies are validated, and a failure answers 400.
        if (op.parameters?.length || op.requestBody) expected.push('400');
        // The resource a path parameter names may not exist.
        if (path.includes('{')) expected.push('404');
        for (const status of expected) {
          const route = `${method.toUpperCase()} ${path} ${status}`;
          checked.push(route);
          const content = op.responses?.[status]?.content;
          if (!isDeepStrictEqual(content, problemContent)) missing.push(route);
        }
      }
    }
    expect(missing).toEqual([]);
    // Guards against the loop matching nothing.
    expect(checked).toEqual(
      expect.arrayContaining(['POST /tasks 400', 'PATCH /tasks/{id} 404']),
    );
  });

  // The React app generates its types from the committed file.
  it('matches the committed openapi.json (run `pnpm api-types`)', async () => {
    const { body: served } = await request(app.getHttpServer())
      .get('/openapi.json')
      .expect(200);
    const committed = JSON.parse(
      await readFile(`${import.meta.dirname}/../openapi.json`, 'utf8'),
    );
    expect(served).toEqual(committed);
  });

  it('serves the Swagger UI reference for the document', async () => {
    const res = await request(app.getHttpServer())
      .get('/reference')
      .expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui.css');
    expect(res.text).toContain('swagger-ui-init.js');
    // The page loads swagger-ui-dist from node_modules, not a CDN.
    expect(res.text).not.toMatch(/jsdelivr|scalar/i);
    await request(app.getHttpServer())
      .get('/reference/swagger-ui.css')
      .expect(200);
  });

  it('rejects non-GET methods and unknown paths under /reference', async () => {
    await request(app.getHttpServer()).get('/reference/anything').expect(404);
    await request(app.getHttpServer()).post('/reference').expect(404);
  });

  // raw: ['json'] keeps @nestjs/swagger's default YAML copy off.
  it('serves the document only at /openapi.json', async () => {
    await request(app.getHttpServer()).get('/reference-yaml').expect(404);
    await request(app.getHttpServer()).get('/reference-json').expect(404);
  });
});
