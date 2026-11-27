import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { DrizzleModule } from './drizzle/drizzle.module';
import { HealthController } from './health/health.controller';
import { BlogModule } from './blog/blog.module';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
      // The env file is picked by the start script (--env-file .env or .env.dev)
      ignoreEnvFile: true,
    }),
    DrizzleModule,
    AuthModule,
    BlogModule,
    AdminModule,
    AiModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
