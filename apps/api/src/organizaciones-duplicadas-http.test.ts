import 'reflect-metadata';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { SessionService, closePool } from '@vt/auth';
import { AppModule } from './app.module';
import { MARIA_VT_IDENTITY } from './mocks/mock-corpus';
import { aislarPlatformAdmin } from './pruebas/platform-admin-aislado';
import { escucharEnLoopback } from './pruebas/escuchar';
import { afirmarSinResiduos, borrarOrganizacionesSembradas, desdePool } from './pruebas/sin-residuos';

describe('#344 · alta de organización sin duplicados', () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let restaurar: () => Promise<void>;
  const sid = 'eeee1111-2222-4333-8444-555555550344';
  // Con la marca de corrida que reconoce VT-SEC-SDLC-001 (minúsculas y guiones,
  // luego un espacio): si la limpieza no llegara a correr, el residuo se sabe
  // de arnés. Hasta el 19-10 era «ZZ Prueba duplicados 344 …» y no se borraba (#404).
  const marca = `zz-duplicados-344-${randomUUID()}`;
  const alta = (legalName: string, kind = 'empresa') => fetch(`${base}/api/v1/admin/organizations`, {
    method: 'POST', headers: { cookie: `vt_sid=${sid}`, 'content-type': 'application/json' }, body: JSON.stringify({ legalName, kind }),
  });

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_MIGRATION_URL!);
    pool = new Pool({ connectionString: url.toString(), max: 1 });
    restaurar = await aislarPlatformAdmin(pool, [MARIA_VT_IDENTITY]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    await escucharEnLoopback(app);
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    await app.get(SessionService).registerFixture(sid, { identityId: MARIA_VT_IDENTITY });
  });
  afterAll(async () => {
    // Hasta el 19-10 decía «la base es desechable y la elimina el ejecutor»; la
    // suite completa corre sobre vt_dev, que no se elimina, y cada corrida
    // dejaba cuatro organizaciones (#404). Se retiran las de ESTA corrida, con
    // su bitácora, por la marca única: la auditoría ajena no se toca.
    if (pool) {
      const migrador = desdePool(pool);
      const mias = (
        await pool.query<{ id: string }>('SELECT id FROM organization WHERE legal_name LIKE $1', [`${marca} %`])
      ).rows.map((r) => r.id);
      await borrarOrganizacionesSembradas(migrador, mias);
      await afirmarSinResiduos(migrador, 'organizaciones-duplicadas-http', { organizaciones: mias });
    }
    if (app) await app.close();
    if (restaurar) await restaurar();
    if (pool) await pool.end();
    await closePool();
  });

  it('el segundo alta exacta es 409 con mensaje, no otra organización', async () => {
    expect((await alta(`${marca} secuencial`)).status).toBe(201);
    const segunda = await alta(`${marca} secuencial`);
    expect(segunda.status).toBe(409);
    expect((await segunda.json()).error.message).toMatch(/ya existe.*consulta/i);
  });
  it('dos altas simultáneas dejan una sola fila', async () => {
    const respuestas = await Promise.all([alta(`${marca} carrera`), alta(`${marca} carrera`)]);
    expect(respuestas.map(r => r.status).sort()).toEqual([201, 409]);
    const filas = await pool.query('SELECT count(*)::int AS n FROM organization WHERE legal_name=$1 AND kind=$2', [`${marca} carrera`, 'empresa']);
    expect(filas.rows[0].n).toBe(1);
  });
  it('otro tipo se conserva distinto y se recortan espacios de los extremos', async () => {
    expect((await alta(`${marca} tipos`)).status).toBe(201);
    expect((await alta(`${marca} tipos`, 'universidad')).status).toBe(201);
    expect((await alta(`  ${marca} tipos  `)).status).toBe(409);
  });
});
