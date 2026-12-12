import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { z } from 'zod';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { postgresOptions } from './database/database-options.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: z.object({
        PORT: z.coerce.number().default(3000),
        DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
      }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...postgresOptions(config.getOrThrow<string>('DATABASE_URL')),
        // Entities registered with TypeOrmModule.forFeature() in feature modules.
        autoLoadEntities: true,
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
