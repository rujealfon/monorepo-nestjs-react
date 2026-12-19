import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';

import { PROBLEM_DETAILS_MEDIA_TYPE } from './common/problem-details.js';

export const openApiDocumentPath = '/openapi.json';
export const apiReferencePath = '/reference';

/**
 * Whether to serve the docs: OPENAPI_ENABLED when it is set, otherwise
 * everywhere but production. The routes bypass guards, so they publish the
 * API's shape to anyone who can reach it.
 */
export function shouldServeOpenApi(env: {
  NODE_ENV?: string;
  OPENAPI_ENABLED?: boolean;
}): boolean {
  return env.OPENAPI_ENABLED ?? env.NODE_ENV !== 'production';
}

/** `shouldServeOpenApi()` for the app's validated configuration. */
export function isOpenApiEnabled(app: INestApplication): boolean {
  const config = app.get(ConfigService);
  return shouldServeOpenApi({
    NODE_ENV: config.get<string>('NODE_ENV'),
    OPENAPI_ENABLED: config.get<boolean>('OPENAPI_ENABLED'),
  });
}

/**
 * Builds the OpenAPI document from the routes and their zod schemas
 * (`@Body({ schema })`, `@ApiOkResponse({ standardSchema })`), which are
 * derived from the Drizzle tables. Shared by `setupOpenApi()` and
 * `bun run openapi:emit`, so the served and committed documents match.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('API')
    .setDescription('The monorepo API. Generated from the routes and schemas.')
    .setVersion('1.0')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  // setup() serves the document outside Nest's router, so it isn't listed.
  document.paths[openApiDocumentPath] = {
    get: {
      summary: 'This OpenAPI document',
      tags: ['docs'],
      responses: { '200': { description: 'The OpenAPI document' } },
    },
  };
  useProblemDetailsMediaType(document);
  return document;
}

// @nestjs/swagger documents responses under the handler's `produces` (default
// application/json) and has no per-response media type for a `standardSchema`.
// Error responses are sent as application/problem+json, so move every response
// that references the ProblemDetails schema to that media type.
function useProblemDetailsMediaType(document: OpenAPIObject): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const operation of Object.values(pathItem)) {
      if (!isOperation(operation)) {
        continue;
      }
      for (const response of Object.values(operation.responses ?? {})) {
        if (!response || '$ref' in response) {
          continue;
        }
        const content = response.content;
        const json = content?.['application/json'];
        if (
          content &&
          json &&
          typeof json.schema === 'object' &&
          json.schema !== null &&
          '$ref' in json.schema &&
          json.schema.$ref === '#/components/schemas/ProblemDetails'
        ) {
          content[PROBLEM_DETAILS_MEDIA_TYPE] = json;
          delete content['application/json'];
        }
      }
    }
  }
}

function isOperation(value: unknown): value is OperationObject {
  return typeof value === 'object' && value !== null && 'responses' in value;
}

/**
 * Serves the Swagger UI at /reference and the OpenAPI document at
 * /openapi.json. Call before `app.listen()`.
 *
 * Swagger UI's assets are read from `swagger-ui-dist` in `node_modules` and
 * served under /reference, so the page loads nothing from a CDN.
 */
export function setupOpenApi(app: INestApplication): void {
  // Built now, not on the first request, so a schema that can't be converted
  // stops the app at boot instead of answering 500 later.
  const document = buildOpenApiDocument(app);

  SwaggerModule.setup(apiReferencePath.slice(1), app, document, {
    jsonDocumentUrl: openApiDocumentPath,
    raw: ['json'],
    customSiteTitle: 'API reference',
  });
}
