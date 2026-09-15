/**
 * El detector de fronteras, caso a caso — incluidos los tres agujeros que las
 * regex dejaban pasar (14-09-2026).
 *
 * `moduloDestino` es pura a propósito: estos casos se prueban con rutas
 * sintéticas, sin plantar fugas en el árbol de trabajo. Plantar archivos en
 * `apps/api/src` para probar un control es exactamente cómo un agente
 * contaminó un commit ajeno ese mismo día.
 *
 * Cada agujero histórico lleva su propio caso con nombre: si alguien «optimiza»
 * el detector de vuelta a una ortografía, el caso le dice qué rompió y cuándo
 * se pagó la última vez.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { moduloDestino } from "../check-boundaries.mjs";

const CONOCIDOS = new Set(["audit", "needs", "challenges", "organizations"]);

test("agujero 1 (14-09): «../audit» sin barra —el barril del vecino— es cruzar", () => {
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "../audit", CONOCIDOS),
    "audit",
  );
});

test("agujero 2 (14-09): «../../audit/x» desde un subdirectorio del módulo", () => {
  // Hoy los 68 archivos viven en la raíz de su módulo; el día que alguien
  // ordene uno en carpetas, esta era la ceguera que se estrenaba sola.
  assert.equal(
    moduloDestino("modules/needs/interno/ayudante.ts", "../../audit/audit.service", CONOCIDOS),
    "audit",
  );
});

test("agujero 3 (14-09): «@/modules/audit» sin barra final", () => {
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "@/modules/audit", CONOCIDOS),
    "audit",
  );
});

test("las tres ortografías del 07-09 se siguen viendo (regresión)", () => {
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "../../modules/audit/audit.service", CONOCIDOS),
    "audit",
  );
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "@/modules/audit/audit.service", CONOCIDOS),
    "audit",
  );
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "../audit/audit.service", CONOCIDOS),
    "audit",
  );
});

test("la arista real del árbol: challenges importa es-uuid de needs", () => {
  assert.equal(
    moduloDestino("modules/challenges/challenge.service.ts", "../needs/es-uuid", CONOCIDOS),
    "needs",
  );
});

test("«../db/pool» no es un módulo: sin el catálogo de conocidos lo parecería", () => {
  assert.equal(moduloDestino("modules/needs/need.service.ts", "../db/pool", CONOCIDOS), null);
});

test("lo propio no es frontera: «./ayudante» y «../needs/x» desde needs", () => {
  assert.equal(moduloDestino("modules/needs/need.service.ts", "./ayudante", CONOCIDOS), null);
  assert.equal(moduloDestino("modules/needs/interno/f.ts", "../otro-fichero", CONOCIDOS), null);
});

test("los paquetes compartidos están permitidos por diseño", () => {
  assert.equal(moduloDestino("modules/needs/need.service.ts", "@vt/contracts", CONOCIDOS), null);
  assert.equal(moduloDestino("modules/needs/need.service.ts", "node:crypto", CONOCIDOS), null);
  assert.equal(moduloDestino("modules/needs/need.service.ts", "@nestjs/common", CONOCIDOS), null);
});

test("salir de modules/ hacia arriba no aterriza en ningún módulo", () => {
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "../../auth/cookies", CONOCIDOS),
    null,
  );
  assert.equal(
    moduloDestino("modules/needs/need.service.ts", "../../../packages/auth/src", CONOCIDOS),
    null,
  );
});

test("win32: la misma respuesta con barras invertidas en la ruta del archivo", () => {
  // `relative()` en win32 devuelve barras invertidas, y una diferencia de
  // plataforma ya dejó este guion corriendo a ciegas una vez (T03-F2).
  assert.equal(
    moduloDestino("modules\\needs\\need.service.ts", "../audit", CONOCIDOS),
    "audit",
  );
  assert.equal(
    moduloDestino("modules\\needs\\interno\\f.ts", "../../audit/x", CONOCIDOS),
    "audit",
  );
});
