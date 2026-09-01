/**
 * Bootstrap NestJS para VS-01 API.
 * Registra middleware de RequestContext (cls-hooked) y guards de policy.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 * CODE-05: Inicia mock OIDC server en desarrollo.
 */
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { startOIDCMockServer } from "./modules/auth/oidc-mock.server";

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
      if (key && key.trim() && !(key.trim() in process.env)) {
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

  const app = await NestFactory.create(AppModule);

  // CORS PRIMERO (antes de cualquier otro middleware)
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Prefix global para todos los endpoints
  app.setGlobalPrefix("api/v1");

  await app.listen(process.env.PORT || 3000);
  console.log(`✓ VS-01 API running on http://localhost:${process.env.PORT || 3000}/api/v1`);
}

bootstrap().catch((err) => {
  console.error("Bootstrap error:", err);
  process.exit(1);
});
