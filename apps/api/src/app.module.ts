import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ZodSerializerInterceptor } from 'nestjs-zod';
import { HttpExceptionFilter } from './common/http/http-exception.filter.js';
import { AppZodValidationPipe } from './common/validation/zod-validation.pipe.js';
import { type Env, validateEnv } from './config/env.js';
import { loggerParams } from './config/logger.js';
import { ClockModule } from './common/clock/clock.js';
import { AppointmentsModule } from './modules/appointments/appointments.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { CarriersModule } from './modules/carriers/carriers.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AvailabilityModule } from './modules/availability/availability.module.js';
import { CsrfGuard, JwtAuthGuard, RolesGuard } from './modules/auth/guards.js';
import { DomainEventsModule } from './modules/events/domain-events.js';
import { HealthModule } from './modules/health/health.module.js';
import { LiveModule } from './modules/live/live.module.js';
import { MaintenanceModule } from './modules/maintenance/maintenance.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PrismaModule } from './modules/prisma/prisma.module.js';
import { StatsModule } from './modules/stats/stats.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { YardsModule } from './modules/yards/yards.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Lokalnie: .env w katalogu api lub w root monorepo. W Dockerze zmienne przychodzą z compose.
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        loggerParams({
          LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
          LOG_PRETTY: config.get('LOG_PRETTY', { infer: true }),
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
        }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Limit ogólny na IP; ostrzejsze limity na logowaniu (@Throttle).
        throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
        // W testach e2e limit wyłączony (wiele żądań z jednego IP), chyba że test go włączy.
        skipIf: () =>
          config.get('NODE_ENV', { infer: true }) === 'test' &&
          process.env['THROTTLE_IN_TESTS'] !== 'true',
      }),
    }),
    ClockModule,
    DomainEventsModule,
    PrismaModule,
    AuditModule,
    AuthModule,
    HealthModule,
    YardsModule,
    AvailabilityModule,
    AppointmentsModule,
    CarriersModule,
    NotificationsModule,
    UsersModule,
    MaintenanceModule,
    LiveModule,
    StatsModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: AppZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // Globalne guardy w kolejności: limit żądań → uwierzytelnienie → role → CSRF.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
