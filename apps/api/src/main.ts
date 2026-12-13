import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';

import { AppModule } from './app.module.js';
import { isOpenApiEnabled, setupOpenApi } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, new NodeAdapter());
  if (isOpenApiEnabled(app)) {
    setupOpenApi(app);
  }
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
