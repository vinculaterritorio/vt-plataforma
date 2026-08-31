/**
 * Bootstrap NestJS para VS-01 API.
 * Registra middleware de RequestContext (cls-hooked) y guards de policy.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 */
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Prefix global para todos los endpoints
  app.setGlobalPrefix("api/v1");

  await app.listen(process.env.PORT || 3000);
  console.log(`✓ VS-01 API running on http://localhost:${process.env.PORT || 3000}/api/v1`);
}

bootstrap().catch((err) => {
  console.error("Bootstrap error:", err);
  process.exit(1);
});
