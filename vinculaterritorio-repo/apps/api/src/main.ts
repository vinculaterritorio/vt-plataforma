/**
 * Bootstrap NestJS para VS-01 API.
 * Registra middleware de RequestContext (cls-hooked) y guards de policy.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 * CODE-05: Inicia mock OIDC server en desarrollo.
 */
// Primero de todo: hay módulos que leen process.env al evaluarse.
import "./env";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { getPool } from "@vt/auth";
import { AppModule, GlobalExceptionFilter } from "./app.module";
import { startOIDCMockServer } from "./modules/auth/oidc-mock.server";
import { createTestRoutes } from "./routes/test-routes";

// Carga .env manualmente
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
const envPath = resolve(process.cwd(), '../../..', '.env');
if (existsSync(envPath)) {
  try {
    const envContent = readFileSync(envPath, 'utf-8');
    envContent.split('\n').forEach(line => {
      if (line.startsWith('#') || !line.trim()) return;
      const [key, ...valueParts] = line.split('=');
      // T02-F1: el entorno del proceso GANA — el .env solo rellena lo ausente.
      // (El .env de la raíz pertenece a otro contexto y no debe pisar la config dev.)
      // IMPORTANTE: Verificar que el VALOR está vacío, no solo que la clave no existe.
      // Si apps/api/.env tiene AUTH0_DOMAIN="" (plantilla vacía), necesitamos overridearlo
      // con el valor real de la raíz. !(key in process.env) sería FALSE porque la clave
      // existe pero con valor vacío; !process.env[key] es TRUE si el valor es falsy.
      if (key && key.trim() && !process.env[key.trim()]) {
        process.env[key.trim()] = valueParts.join('=').trim();
      }
    });
  } catch (err) {
    // Silencio si falla
  }
}

async function bootstrap() {
  // El mock OIDC NO se levanta en el producto. Solo tests (aceptacion.qa) o
  // VT_OIDC_MOCK=1 lo arrancan. El dueño pidió Google real, no un picker.
  if (process.env.VT_OIDC_MOCK === "1") {
    try {
      startOIDCMockServer(9090);
    } catch (err) {
      console.warn("Mock OIDC no pudo iniciarse:", (err as Error).message);
    }
  }

  // Precondición obligatoria: sin PostgreSQL no hay login (S-001/S-002).
  // Fallar aquí evita diagnósticos engañosos durante el callback OAuth.
  try {
    await getPool().query("SELECT 1");
  } catch (err) {
    console.error(
      "PostgreSQL no disponible. Revisa DATABASE_URL y que el puerto de la base esté activo.",
      err instanceof Error ? err.message : "unknown",
    );
    process.exit(1);
  }

  const app = await NestFactory.create(AppModule);

  // Security headers (helmet) PRIMERO
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    noSniff: true,
    xssFilter: true,
  }));

  // CORS (después de helmet)
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Prefix global para todos los endpoints
  app.setGlobalPrefix("api/v1");

  /**
   * El filtro estaba escrito y NUNCA registrado: cualquier DomainError salía como
   * `{"statusCode":500,"message":"Internal server error"}`, de modo que pedir una
   * necesidad de otra organización devolvía 500 en vez del 404 que exige B3 §33.
   * Los envelopes VT_* que sí aparecían venían del cuerpo de cada HttpException,
   * no del filtro, y eso escondía el agujero.
   */
  app.useGlobalFilters(new GlobalExceptionFilter());

  // E2E test routes (development mode only)
  if (process.env.NODE_ENV === "development") {
    app.use(createTestRoutes());
  }

  await app.listen(process.env.PORT || 3000);
  console.log(`✓ VS-01 API running on http://localhost:${process.env.PORT || 3000}/api/v1`);
}

bootstrap().catch((err) => {
  console.error("Bootstrap error:", err);
  process.exit(1);
});
