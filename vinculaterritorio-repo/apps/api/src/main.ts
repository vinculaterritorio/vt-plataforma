/**
 * Bootstrap NestJS para VS-01 API.
 * Registra middleware de RequestContext (cls-hooked) y guards de policy.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 */
// Primero de todo: hay módulos que leen process.env al evaluarse.
import "./env";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule, GlobalExceptionFilter } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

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

  await app.listen(process.env.PORT || 3000);
  console.log(`✓ VS-01 API running on http://localhost:${process.env.PORT || 3000}/api/v1`);
}

bootstrap().catch((err) => {
  console.error("Bootstrap error:", err);
  process.exit(1);
});
