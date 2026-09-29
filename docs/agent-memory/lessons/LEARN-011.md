---
id: LEARN-011
title: "Production Config Verification — Environment-Specific Security"
date: 2026-09-23
task: "Issue #178 production hygiene: PGSSLMODE=disable inadecuado para prod"
component: "apps/api/src/main.ts, .env"
type: RULE
memory: procedimental
status: ACTIVE
confidence: MEDIUM
tags:
  - production
  - security
  - configuration
  - audit
references:
  - "issue:#178"
  - "L-106 demo real #71"
  - "LEARN-009 Deploy Identity"
supersedes: []
---

# Production Config Verification — Environment-Specific Security

## Observation

En issue #178 se identificó que `.env` tiene `PGSSLMODE=disable` que es correcto para **local development** pero inapropiado para **producción**. El problema no es que esté deshabilitado en local, sino que **no hay verificación en runtime** de que la configuración es la correcta para el entorno actual.

**Failure scenario:**
1. Local tiene PGSSLMODE=disable (correcto para development)
2. Alguien copia .env a producción sin cambiar
3. Production ahora tiene PGSSLMODE=disable (inseguro)
4. No hay log que advierta de esta configuración
5. SSL verification está deshabilitado en producción sin saberlo

## Evidence

- `.env` actual muestra `PGSSLMODE=disable` (correcto para local)
- Issue #178 reporta que "Data UI en base vacía, PGSSLMODE=disable" — implica que está así también en producción
- LEARN-009 establece que identidad de despliegue debe ser auditada (commit, config, etc.)
- Relación: como VT_COMMIT debe logueararse, PGSSLMODE también debe ser verificable

## Lesson

**Regla: Configuration crítica (SSL, auth, secrets scope) DEBE ser verificable y auditada en bootstrap.**

Similar a LEARN-009 (identidad de código), identidad de **configuración** es crítica. El agente (o humano) debe poder responder en < 10s:
- ¿Qué DATABASE_URL está activa?
- ¿PGSSLMODE está habilitado?
- ¿Node environment es correcto?

## Rule

**SI:** Código arranca en producción  
**ENTONCES:**
  1. Log de bootstrap incluye DATABASE_URL (sanitizado: no password)
  2. Log de bootstrap incluye PGSSLMODE y NODE_ENV
  3. Si NODE_ENV !== "production", alerta roja (never start prod with NODE_ENV=development)
  4. Cada cambio de configuración se audita (cuándo, quién, valor anterior)

**CÓMO VERIFICAR (test):**
```bash
grep "DATABASE_URL" logs/bootstrap.log  # debe estar (sin password)
grep "PGSSLMODE" logs/bootstrap.log     # debe estar
grep "NODE_ENV" logs/bootstrap.log      # debe estar, debe ser "production"
```

## Applies When

- Despliegue a producción (cualquier plataforma)
- Configuración crítica para seguridad (SSL, auth, secrets)
- Ambiente donde otros usuarios dependen de que config es correcta

## Does Not Apply When

- Local development (PGSSLMODE=disable es aceptable)
- Configuración opcional (colors, log level, etc.)

## Materialized As

- **Test:** apps/api/src/main.test.ts → verifica que bootstrap logs incluyen DATABASE_URL (sanitizado), PGSSLMODE, NODE_ENV
- **Script:** vigilar-produccion.mjs extendido → verifica que PGSSLMODE=require en prod (via GET /health detail)
- **Gate H5:** Validador rechaza bootstrap sin logging de config crítica

## Severity

Alta — configuration insegura puede pasar desapercibida en producción, causando vulnerabilidades de seguridad.

## Confidence

MEDIUM — Identificada en ciclo L4 real (#178), pero no ejecutada in-session. Confianza en patrón es HIGH; confianza en materialización es MEDIUM (requiere implementación en main.ts + test).

## Supersedes

Ninguno (lección nueva).
