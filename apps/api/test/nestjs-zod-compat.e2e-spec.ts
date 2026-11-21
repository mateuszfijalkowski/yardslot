/**
 * Spike / test zgodności: nestjs-zod 5.6.0 deklaruje peer @nestjs/* ^11, a używamy NestJS 12.
 * Ten plik sprawdza wszystko, na czym projekt będzie polegał (ADR 0006):
 *  1. walidacja body/query przez globalny pipe → 422 w formacie API,
 *  2. serializacja odpowiedzi (wycinanie pól spoza schematu – ochrona przed wyciekiem danych),
 *  3. generowanie OpenAPI ze schematów zod (Swagger) po `cleanupOpenApiDoc`.
 * Jeśli po aktualizacji którejś biblioteki ten test padnie – patrz plan B w ADR 0006.
 */
import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import request from 'supertest';
import { z } from 'zod';
import { createOpenApiDocument } from '../src/app.setup.js';
import { Public } from '../src/modules/auth/decorators.js';
import { createTestApp } from './create-test-app.js';

const createThingSchema = z
  .object({
    name: z.string().min(3).max(50),
    vehicleCount: z.number().int().min(1).max(10),
    type: z.enum(['DELIVERY', 'PICKUP']),
    note: z.string().max(500).optional(),
  })
  .meta({ id: 'CompatCreateThing' });

const thingSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    vehicleCount: z.number().int(),
  })
  .meta({ id: 'CompatThing' });

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

class CreateThingDto extends createZodDto(createThingSchema) {}
class ThingDto extends createZodDto(thingSchema) {}
class ListQueryDto extends createZodDto(listQuerySchema) {}

@Public()
@Controller('compat')
class CompatController {
  @Post()
  @ZodResponse({ type: ThingDto, status: 201 })
  create(@Body() body: CreateThingDto) {
    // Zwracamy celowo dodatkowe pole – serializer musi je wyciąć.
    return {
      id: 'abc',
      name: body.name,
      vehicleCount: body.vehicleCount,
      secret: 'NIE-POWINNO-WYCIEC',
    };
  }

  @Get()
  list(@Query() query: ListQueryDto) {
    return { page: query.page, pageType: typeof query.page };
  }
}

describe('nestjs-zod × NestJS 12 (zgodność)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [CompatController] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('przepuszcza poprawne body i zwraca 201', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/compat')
      .send({ name: 'Laweta', vehicleCount: 3, type: 'PICKUP' })
      .expect(201);
    expect(res.body).toEqual({ id: 'abc', name: 'Laweta', vehicleCount: 3 });
  });

  it('wycina z odpowiedzi pola spoza schematu', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/compat')
      .send({ name: 'Laweta', vehicleCount: 3, type: 'PICKUP' });
    expect(res.body).not.toHaveProperty('secret');
  });

  it('odrzuca niepoprawne body kodem 422 w formacie API', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/compat')
      .send({ name: 'ab', vehicleCount: 11, type: 'OTHER' })
      .expect(422);

    expect(res.body).toMatchObject({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: expect.any(String),
    });
    const paths = (res.body.details as { path: string }[]).map((d) => d.path).sort();
    expect(paths).toEqual(['name', 'type', 'vehicleCount']);
  });

  it('waliduje i konwertuje parametry query', async () => {
    const ok = await request(app.getHttpServer()).get('/api/v1/compat?page=2').expect(200);
    expect(ok.body).toEqual({ page: 2, pageType: 'number' });
    await request(app.getHttpServer()).get('/api/v1/compat?page=0').expect(422);
  });

  it('generuje OpenAPI ze schematów zod (Swagger)', () => {
    const doc = createOpenApiDocument(app);
    const schemas = doc.components?.schemas ?? {};

    const create = schemas['CompatCreateThing'] as {
      properties: Record<string, Record<string, unknown>>;
      required: string[];
    };
    expect(create).toBeDefined();
    expect(create.properties['name']).toMatchObject({
      type: 'string',
      minLength: 3,
      maxLength: 50,
    });
    expect(create.properties['vehicleCount']).toMatchObject({
      type: 'integer',
      minimum: 1,
      maximum: 10,
    });
    expect(create.properties['type']).toMatchObject({ enum: ['DELIVERY', 'PICKUP'] });
    expect(create.required.sort()).toEqual(['name', 'type', 'vehicleCount']);

    // Schematy odpowiedzi dostają sufiks `_Output` (nestjs-zod rozróżnia wejście i wyjście)
    // i `additionalProperties: false` – zgodnie z serializacją wycinającą nadmiarowe pola.
    expect(schemas['CompatThing_Output']).toMatchObject({ additionalProperties: false });
    const post = doc.paths['/api/v1/compat']?.post;
    expect(JSON.stringify(post?.requestBody)).toContain('#/components/schemas/CompatCreateThing');
    expect(JSON.stringify(post?.responses?.['201'])).toContain(
      '#/components/schemas/CompatThing_Output',
    );

    const health = doc.paths['/api/health']?.get;
    expect(JSON.stringify(health?.responses?.['200'])).toContain('HealthResponseDto_Output');
  });
});
