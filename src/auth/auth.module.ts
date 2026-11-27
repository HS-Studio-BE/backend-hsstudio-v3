import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DrizzleModule } from '../drizzle/drizzle.module';
import type { AuthConfig, ServerConfig } from '../config/configuration';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { AuthController } from './auth.controller';

@Global()
@Module({
  imports: [
    DrizzleModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ServerConfig>) => {
        const { jwt } = config.get<AuthConfig>('auth')!;
        if (!jwt.secret) throw new Error('AUTH_JWT_SECRET is not set');
        return {
          secret: jwt.secret,
          signOptions: { expiresIn: `${jwt.expirationInterval}s`, audience: jwt.audience, issuer: jwt.issuer },
          verifyOptions: { audience: jwt.audience, issuer: jwt.issuer },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService],
})
export class AuthModule {}
