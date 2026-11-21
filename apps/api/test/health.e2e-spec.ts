import type { NestExpressApplication } from '@nestjs/platform-express';
import { healthResponseSchema } from '@yardslot/shared';
import request from 'supertest';
import { createTestApp } from './create-test-app.js';

describe('GET /api/health (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('odpowiada 200 i treścią zgodną ze schematem', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(healthResponseSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.status).toBe('ok');
    expect(res.body.checks.database).toBe('up');
  });

  it('nie jest dostępny pod ścieżką wersjonowaną', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(404);
  });

  it('wpuszcza CORS tylko z originu front-endu', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    // Pakiet cors przy originie-stringu zawsze odsyła skonfigurowany origin;
    // przeglądarka blokuje odpowiedź, bo nie zgadza się z originem strony. Kluczowe:
    // obcy origin nigdy nie jest odbity w nagłówku (brak "reflect origin" / "*").
    const other = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(other.headers['access-control-allow-origin']).not.toBe('https://evil.example.com');
    expect(other.headers['access-control-allow-origin']).not.toBe('*');
  });
});
