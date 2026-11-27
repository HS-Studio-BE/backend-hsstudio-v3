import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { CorsConfig, ServerConfig, StorageConfig } from './config/configuration';
import { StorageService } from './storage/storage.service';
import { HttpExceptionFilter } from './lib/http-exception.filter';
import { migrateOnStart } from './drizzle/migrate-on-start';

async function bootstrap() {
  // New migrations first (only with RUN_MIGRATIONS=true, see migrate-on-start)
  await migrateOnStart();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[] = []) => {
        const formattedErrors = errors.reduce(
          (acc, err) => {
            acc[err.property] = Object.values(err.constraints || {});
            return acc;
          },
          {} as Record<string, string[]>,
        );
        return new BadRequestException({ details: { body: formattedErrors } });
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());

  const config = app.get(ConfigService<ServerConfig>);
  const port = config.get<number>('port')!;
  const cors = config.get<CorsConfig>('cors')!;

  app.enableCors({ origin: cors.origins, maxAge: cors.maxAge });
  // The photos are shown on the site, another origin than this API
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // Uploaded photos kept on this server (when there's no R2 bucket)
  if (config.get<StorageConfig>('storage')!.driver === 'disk') {
    app.useStaticAssets(app.get(StorageService).dir, {
      prefix: '/uploads/',
      immutable: true,
      maxAge: '365d',
      index: false,
      dotfiles: 'deny',
    });
  }

  // Photos in a private R2 bucket (no public address of its own, like
  // mi-media's): handed out here at a fixed address, /photos/<key>, so pages,
  // browsers and search engines can keep them. Keys are never reused, so a
  // file never changes and can be kept for a year.
  if (config.get<StorageConfig>('storage')!.proxy) {
    const storage = app.get(StorageService);
    app.getHttpAdapter().getInstance().get(/^\/photos\/(.+)$/, async (req, res, next) => {
      const key = decodeURIComponent((req.params as Record<string, string>)[0] ?? '');
      if (!/^[\w./-]+$/.test(key) || key.includes('..')) return res.status(404).end();
      try {
        const file = await storage.get(key);
        if (!file) return res.status(404).end();
        res.set({
          'Content-Type': file.contentType ?? 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...(file.length ? { 'Content-Length': String(file.length) } : {}),
        });
        file.body.on('error', next).pipe(res);
      } catch (error) {
        next(error);
      }
    });
  }

  await app.listen(port);
}

void bootstrap();
