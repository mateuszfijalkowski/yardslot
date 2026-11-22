import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { Env } from './env.js';

const REQUEST_ID = /^[\w.-]{1,64}$/;

/**
 * Logi strukturalne (pino, JSON). Zasada: **bez danych osobowych** (RODO).
 * - żądanie: identyfikator, metoda, ścieżka **bez query** (wyszukiwarka zawiera rejestracje, VIN-y),
 *   bez nagłówków, ciasteczek, IP i treści;
 * - odpowiedź: tylko kod statusu i czas;
 * - identyfikator żądania z `X-Request-Id` (z proxy) albo nowy – odsyłany w odpowiedzi.
 * Nagłówki z sekretami są dodatkowo maskowane (`redact`), gdyby trafiły do logu inną drogą.
 */
export function loggerParams(env: Pick<Env, 'LOG_LEVEL' | 'LOG_PRETTY' | 'NODE_ENV'>): Params {
  const pretty = env.LOG_PRETTY && env.NODE_ENV !== 'production';
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      ...(pretty && {
        transport: {
          target: 'pino-pretty',
          options: { singleLine: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        },
      }),
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      redact: {
        paths: [
          'req.headers.cookie',
          'req.headers.authorization',
          'req.headers["x-csrf-token"]',
          'res.headers["set-cookie"]',
        ],
        censor: '[ukryte]',
      },
      customLogLevel: (_req, res, error) =>
        error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      // Health-check i długie połączenia SSE nie zaśmiecają logu.
      autoLogging: {
        ignore: (req) => {
          const url = req.url ?? '';
          return url.startsWith('/api/health') || url.endsWith('/events');
        },
      },
      quietReqLogger: true,
    },
  };
}
