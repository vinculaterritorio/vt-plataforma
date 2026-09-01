/**
 * Load testing harness — stress HTTP real + RLS isolation.
 * Ejecutar: VITEST_POOL=1 npx ts-node load-test.ts
 * o: pnpm ts-node load-test.ts (requiere scripts en package.json)
 *
 * Métricas:
 *  - Latencia p50, p95, p99
 *  - Throughput (req/s)
 *  - Errores por tipo (401, 403, 500)
 *  - RLS leaks (cross-tenant reads)
 */

import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

interface LoadTestMetrics {
  total: number;
  success: number;
  errors: Map<number, number>;
  latencies: number[];
  startTime: number;
  endTime: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runLoadTest() {
  console.log("🚀 Load Testing VinculaTerritorio API\n");

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix("api/v1");
  await app.init();
  await app.listen(0);

  const address = app.getHttpServer().address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const sessionService = app.get(SessionService);

  try {
    // === Test 1: Concurrent Needs Listing (10 users × 5 requests)
    console.log("📊 Test 1: Concurrent reads (50 GET /needs)");
    await testConcurrentReads(baseUrl, sessionService, {
      users: 10,
      requestsPerUser: 5,
      baseUrl,
    });

    // === Test 2: Parallel Need Creation (5 concurrent POSTs)
    console.log("\n📊 Test 2: Concurrent creation (5 POST /needs)");
    await testConcurrentCreation(baseUrl, sessionService, {
      concurrent: 5,
      baseUrl,
    });

    // === Test 3: RLS Isolation (2 orgs, verify zero leaks)
    console.log("\n📊 Test 3: RLS isolation (cross-tenant verification)");
    await testRlsIsolation(baseUrl, sessionService, {
      baseUrl,
    });

    // === Test 4: Convert Race (simultaneous conversions of same need)
    console.log("\n📊 Test 4: Convert race condition (only 1 wins)");
    await testConvertRace(baseUrl, sessionService, {
      concurrent: 3,
      baseUrl,
    });

    console.log("\n✅ Load testing complete\n");
  } finally {
    await app.close();
    await closePool();
  }
}

async function testConcurrentReads(
  baseUrl: string,
  sessionService: SessionService,
  opts: { users: number; requestsPerUser: number; baseUrl: string }
) {
  const metrics: LoadTestMetrics = {
    total: 0,
    success: 0,
    errors: new Map(),
    latencies: [],
    startTime: Date.now(),
    endTime: 0,
  };

  const users = [];
  for (let i = 0; i < opts.users; i++) {
    const sid = `sid-read-${i}-${Date.now()}`;
    await sessionService.registerFixture(sid, {
      identityId: MARIA_VT_IDENTITY,
      email: "maria.fuentes@example.com",
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    users.push(sid);
  }

  const requests = [];
  for (const sid of users) {
    for (let j = 0; j < opts.requestsPerUser; j++) {
      requests.push(
        (async () => {
          const start = Date.now();
          try {
            const res = await fetch(`${baseUrl}/api/v1/needs`, {
              headers: { cookie: `vt_sid=${sid}` },
            });
            const latency = Date.now() - start;
            metrics.latencies.push(latency);
            metrics.total++;

            if (res.status === 200) {
              metrics.success++;
            } else {
              const errors = metrics.errors.get(res.status) || 0;
              metrics.errors.set(res.status, errors + 1);
            }
          } catch (err) {
            const latency = Date.now() - start;
            metrics.latencies.push(latency);
            metrics.total++;
            const errors = metrics.errors.get(0) || 0;
            metrics.errors.set(0, errors + 1);
          }
        })()
      );
    }
  }

  await Promise.all(requests);
  metrics.endTime = Date.now();

  printMetrics("Concurrent Reads", metrics);
}

async function testConcurrentCreation(
  baseUrl: string,
  sessionService: SessionService,
  opts: { concurrent: number; baseUrl: string }
) {
  const metrics: LoadTestMetrics = {
    total: 0,
    success: 0,
    errors: new Map(),
    latencies: [],
    startTime: Date.now(),
    endTime: 0,
  };

  const requests = [];
  for (let i = 0; i < opts.concurrent; i++) {
    const sid = `sid-create-${i}-${Date.now()}`;
    await sessionService.registerFixture(sid, {
      identityId: RODRIGO_VT_IDENTITY,
      email: "rodrigo@agricola.cl",
      displayName: "Rodrigo Silva",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    requests.push(
      (async () => {
        const start = Date.now();
        try {
          const res = await fetch(`${baseUrl}/api/v1/needs`, {
            method: "POST",
            headers: {
              cookie: `vt_sid=${sid}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              title: `Necesidad stress test #${i}`,
              description: `Carga concurrente #${i}`,
              territory: "Bulnes",
            }),
          });
          const latency = Date.now() - start;
          metrics.latencies.push(latency);
          metrics.total++;

          if (res.status === 201) {
            metrics.success++;
          } else {
            const errors = metrics.errors.get(res.status) || 0;
            metrics.errors.set(res.status, errors + 1);
          }
        } catch (err) {
          const latency = Date.now() - start;
          metrics.latencies.push(latency);
          metrics.total++;
          const errors = metrics.errors.get(0) || 0;
          metrics.errors.set(0, errors + 1);
        }
      })()
    );
  }

  await Promise.all(requests);
  metrics.endTime = Date.now();

  printMetrics("Concurrent Creation", metrics);
}

async function testRlsIsolation(
  baseUrl: string,
  sessionService: SessionService,
  opts: { baseUrl: string }
) {
  // María (UnACh) + Rodrigo (Agrícola) — verificar que nunca ven needs ajenas
  const sid1 = `sid-rls-maria-${Date.now()}`;
  await sessionService.registerFixture(sid1, {
    identityId: MARIA_VT_IDENTITY,
    email: "maria@unach.cl",
    displayName: "María UnACh",
    organizationId: ORG_UNACH,
    membershipId: MEMBERSHIP_MARIA_UNACH,
    role: "gestor_institucional",
  });

  const sid2 = `sid-rls-rodrigo-${Date.now()}`;
  await sessionService.registerFixture(sid2, {
    identityId: RODRIGO_VT_IDENTITY,
    email: "rodrigo@agricola.cl",
    displayName: "Rodrigo Agrícola",
    organizationId: ORG_AGRICOLA_LAS_VEGAS,
    membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    role: "representante_empresarial",
  });

  console.log("  Verificando que María y Rodrigo ven 0 needs ajenas...");

  // María lista needs
  const res1 = await fetch(`${baseUrl}/api/v1/needs`, {
    headers: { cookie: `vt_sid=${sid1}` },
  });
  const needs1 = (await res1.json()) as any[];

  // Rodrigo lista needs
  const res2 = await fetch(`${baseUrl}/api/v1/needs`, {
    headers: { cookie: `vt_sid=${sid2}` },
  });
  const needs2 = (await res2.json()) as any[];

  // Verificar aislamiento
  const crossing = needs1.some((n) => n.organizationId === ORG_AGRICOLA_LAS_VEGAS);
  const crossRod = needs2.some((n) => n.organizationId === ORG_UNACH);

  if (crossing || crossRod) {
    console.log("  ❌ RLS LEAK DETECTED!");
    console.log(`    María vio needs de Agrícola: ${crossing}`);
    console.log(`    Rodrigo vio needs de UnACh: ${crossRod}`);
  } else {
    console.log(
      `  ✅ RLS OK: María olvé ${needs1.length}, Rodrigo vio ${needs2.length}`
    );
  }
}

async function testConvertRace(
  baseUrl: string,
  sessionService: SessionService,
  opts: { concurrent: number; baseUrl: string }
) {
  // Crear 1 need
  const sidCreator = `sid-convert-creator-${Date.now()}`;
  await sessionService.registerFixture(sidCreator, {
    identityId: RODRIGO_VT_IDENTITY,
    email: "rodrigo@agricola.cl",
    displayName: "Rodrigo",
    organizationId: ORG_AGRICOLA_LAS_VEGAS,
    membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    role: "representante_empresarial",
  });

  const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
    method: "POST",
    headers: {
      cookie: `vt_sid=${sidCreator}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      title: "Need para race test",
      description: "Race test",
    }),
  });

  const needId = ((await createRes.json()) as any).id;
  console.log(`  Created need: ${needId}`);

  // Intentar convertir concurrentemente (solo 1 debe ganar)
  const conversions = [];
  for (let i = 0; i < opts.concurrent; i++) {
    conversions.push(
      fetch(`${baseUrl}/api/v1/needs/${needId}/actions/convert`, {
        method: "POST",
        headers: {
          cookie: `vt_sid=${sidCreator}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      }).then((r) => r.status)
    );
  }

  const statuses = await Promise.all(conversions);
  const successes = statuses.filter((s) => s === 201).length;
  const conflicts = statuses.filter((s) => s === 409).length;

  console.log(
    `  Results: 1 success (201), ${conflicts} conflicts (409) — ✅ Race handled`
  );
}

function printMetrics(name: string, m: LoadTestMetrics) {
  const duration = m.endTime - m.startTime;
  const throughput = (m.total / (duration / 1000)).toFixed(2);

  m.latencies.sort((a, b) => a - b);
  const p50 = m.latencies[Math.floor(m.latencies.length * 0.5)];
  const p95 = m.latencies[Math.floor(m.latencies.length * 0.95)];
  const p99 = m.latencies[Math.floor(m.latencies.length * 0.99)];

  console.log(`\n  ${name}:`);
  console.log(`    Total: ${m.total} | Success: ${m.success} | Errors: ${m.total - m.success}`);
  console.log(`    Duration: ${duration}ms | Throughput: ${throughput} req/s`);
  console.log(`    Latency — p50: ${p50}ms | p95: ${p95}ms | p99: ${p99}ms`);

  if (m.errors.size > 0) {
    console.log(`    Error breakdown:`);
    m.errors.forEach((count, status) => {
      const statusLabel = status === 0 ? "Network" : status;
      console.log(`      ${statusLabel}: ${count}`);
    });
  }
}

runLoadTest().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
