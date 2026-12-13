import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuditModule } from '../audit/index.js';
import { CONFIG, type Config } from '../config.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard, PlatformGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { RateLimiter } from './rate-limiter.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    AuditModule,
    JwtModule.registerAsync({
      inject: [CONFIG],
      useFactory: (config: Config) => ({
        secret: config.jwtSecret,
        signOptions: { expiresIn: '15m', algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, UsersService, RateLimiter, PlatformGuard, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [UsersService, RateLimiter, PlatformGuard],
})
export class AuthModule {}
