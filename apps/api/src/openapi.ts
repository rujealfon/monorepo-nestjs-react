import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';

export const openApiDocumentPath = '/openapi.json';
export const apiReferencePath = '/reference';

// The Scalar bundle the reference page loads from jsDelivr. Pinned, so the page
// doesn't change under us; bump it on purpose.
const scalarCdn = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.88.0';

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
 * `pnpm openapi:emit`, so the served and committed documents match.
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
  return document;
}

/**
 * Serves the OpenAPI document at /openapi.json and a Scalar API reference at
 * /reference. Call before `app.listen()`.
 */
export function setupOpenApi(app: INestApplication): void {
  // Built now, not on the first request, so a schema that can't be converted
  // stops the app at boot instead of answering 500 later.
  const document = buildOpenApiDocument(app);

  SwaggerModule.setup('openapi', app, document, {
    ui: false,
    raw: ['json'],
    jsonDocumentUrl: openApiDocumentPath,
  });

  // A GET route on the exact path. app.use() would answer every method and
  // every subpath (/reference/anything) with this page.
  app.getHttpAdapter().get(
    apiReferencePath,
    apiReference({
      url: openApiDocumentPath,
      cdn: scalarCdn,
      pageTitle: 'API reference',
    }),
  );
}
