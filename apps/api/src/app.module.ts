import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';

import { ProblemDetailsValidationPipe } from './common/problem-details-validation.pipe.js';
import { ProblemDetailsFilter } from './common/problem-details.filter.js';
import { TasksModule } from './tasks/tasks.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: z.object({
        PORT: z.coerce.number().default(3000),
        // Any value: only 'production' changes behaviour (the docs gate).
        NODE_ENV: z.string().default('development'),
        // Serve /openapi.json and /reference. Unset or empty: everywhere but
        // production.
        OPENAPI_ENABLED: z.preprocess(
          (value) => (value === '' ? undefined : value),
          z.stringbool().optional(),
        ),
        DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
      }),
    }),
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        drizzle,
        connection: config.getOrThrow<string>('DATABASE_URL'),
      }),
    }),
    TasksModule,
  ],
  providers: [
    // Validates every parameter declared with { schema }, e.g. @Body({ schema }),
    // and answers failures as Problem Details.
    { provide: APP_PIPE, useClass: ProblemDetailsValidationPipe },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}
