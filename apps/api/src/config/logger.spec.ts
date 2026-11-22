import type { IncomingMessage, ServerResponse } from 'node:http';
import { loggerParams } from './logger.js';

type HttpOptions = Exclude<ReturnType<typeof loggerParams>['pinoHttp'], unknown[] | undefined> & {
  serializers: Record<string, (value: unknown) => unknown>;
  genReqId: (req: IncomingMessage, res: ServerResponse) => string;
  customLogLevel: (req: IncomingMessage, res: ServerResponse, error?: Error) => string;
  autoLogging: { ignore: (req: IncomingMessage) => boolean };
};

const options = (env: Partial<Parameters<typeof loggerParams>[0]> = {}) =>
  loggerParams({ LOG_LEVEL: 'info', LOG_PRETTY: false, NODE_ENV: 'test', ...env })
    .pinoHttp as HttpOptions;

describe('logi pino – bez danych osobowych', () => {
  it('żądanie: ścieżka bez query, bez nagłówków i IP; odpowiedź: tylko status', () => {
    const { serializers } = options();
    expect(
      serializers['req']!({
        id: 'abc',
        method: 'GET',
        url: '/api/v1/appointments?q=WX1234A&status=CONFIRMED',
        headers: { cookie: 'ys_at=secret' },
        remoteAddress: '203.0.113.7',
      }),
    ).toEqual({ id: 'abc', method: 'GET', path: '/api/v1/appointments' });
    expect(serializers['res']!({ statusCode: 201, headers: { 'set-cookie': 'x' } })).toEqual({
      statusCode: 201,
    });
  });

  it('identyfikator żądania: poprawny z nagłówka albo nowy UUID, zawsze w odpowiedzi', () => {
    const { genReqId } = options();
    const headers: Record<string, string> = {};
    const res = {
      setHeader: (k: string, v: string) => (headers[k] = v),
    } as unknown as ServerResponse;
    expect(genReqId({ headers: { 'x-request-id': 'proxy-123' } } as never, res)).toBe('proxy-123');
    expect(headers['X-Request-Id']).toBe('proxy-123');
    // Wstrzyknięcie do logu (nowa linia, za długie) → ignorowane, nowy identyfikator.
    const id = genReqId({ headers: { 'x-request-id': 'zły\nwpis' } } as never, res);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('poziom wg statusu; health-check i SSE bez logu żądań; pretty tylko poza produkcją', () => {
    const o = options();
    const level = (status: number, error?: Error) =>
      o.customLogLevel({} as never, { statusCode: status } as never, error);
    expect([level(200), level(404), level(500), level(200, new Error('x'))]).toEqual([
      'info',
      'warn',
      'error',
      'error',
    ]);
    expect(o.autoLogging.ignore({ url: '/api/health' } as never)).toBe(true);
    expect(o.autoLogging.ignore({ url: '/api/v1/staff/events' } as never)).toBe(true);
    expect(o.autoLogging.ignore({ url: '/api/v1/appointments' } as never)).toBe(false);
    expect(options({ LOG_PRETTY: true, NODE_ENV: 'development' })).toHaveProperty('transport');
    expect(options({ LOG_PRETTY: true, NODE_ENV: 'production' })).not.toHaveProperty('transport');
  });
});
