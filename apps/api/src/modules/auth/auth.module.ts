import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../config/env.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

const JWT_ISSUER = 'yardslot-api';
const JWT_AUDIENCE = 'yardslot-web';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
        signOptions: { algorithm: 'HS256', issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
        // Jawna lista algorytmów – ochrona przed atakiem `alg: none` / podmianą algorytmu.
        verifyOptions: { algorithms: ['HS256'], issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
      }),
    }),
  ],
  controllers: [AuthController],
  // Globalne guardy (kolejność!) rejestruje AppModule.
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
