---
id: LEARN-009
title: "Identidad de Despliegue: Commit Debe Ser Auditable"
date: 2026-09-23
task: "Despliegue de producción de 20h sin identidad; resolución L-173..L-177"
component: "scripts/desplegar-api.sh, apps/api/src/main.ts, apps/api/Dockerfile"
type: RULE
memory: procedimental
status: ACTIVE
confidence: HIGH
tags:
  - deployment
  - production
  - audit
  - identity
references:
  - "issue:#173"
  - "L-173 LEDGER (20 horas sin identidad)"
  - "L-181/L-182 LEDGER (commit verification)"
  - "file:scripts/desplegar-api.sh"
  - "file:apps/api/src/main.ts (logs [build] commit=...)"
supersedes: []
---

# Identidad de Despliegue: Commit Debe Ser Auditable

## Observation

El 2026-09-16 a las 18:44Z se desplegó una imagen del API sin identidad de commit. En producción, `/health` no revelaba qué código estaba corriendo, solo `imageDigest`. Por 20 horas corrieron 8 merges — cambios importantes como RLS purge (L-165) — sin saber si estaban deployados.

**Failure scenario:**
1. Merge #165 a main (fix importante)
2. `bash scripts/desplegar-api.sh` — falla (revisión del runbook revela: `railway up` no soporta `--build-arg` en versión 5.35)
3. Imagen antigua sigue corriendo 20h
4. Oncall investiga: `/health` 200, métricas OK, ¿por qué falla?
5. **Investigación tarda 6h porque no hay identidad del commit en vivo**
6. Finalmente: `VT_COMMIT` enviado como service variable a Railway, imagen actualizada, `a6989b7` corre en vivo
7. Verificación: `api=a6989b7 main=a6989b7 ✓` (línea nueva que no existía antes)

## Evidence

- **Despliegue sin identidad:** Deployment 87fef02c con `imageDigest` pero sin `VT_COMMIT`
- **Delay en detección:** 20 horas, 8 merges, ningún indicador automático de desfase
- **Runbook de despliegue fallido:** `railway up --build-arg VT_COMMIT=...` no funciona (CLI 5.35)
- **Fix:** `scripts/desplegar-api.sh` ahora:
  1. Niégate si árbol sucio o no está en `main`
  2. Imprime punto de retorno ANTES de subir
  3. Fija `VT_COMMIT` como variable de servicio (no build-arg)
  4. Post-deploy, `scripts/vigilar-produccion.mjs` compara `api=<commit> main=<commit>`
- **Verificación post-deploy:** Logs del API: `[build] commit=a6989b7e… entorno=production` (L-182)

## Lesson

**Regla: Todo despliegue de producción DEBE ser auditable a nivel de commit.**

Un despliegue sin identidad es un defecto de seguridad y operabilidad. El código corriendo en producción debe poder responderse en < 10s:
- ¿Qué commit es?
- ¿Coincide con lo que creo que está?
- ¿Cuándo se desplegó?

## Rule

**SI:** Despliegas código a producción  
**ENTONCES:** Antes de iniciar:
  1. Verifica árbol limpio (`git status`)
  2. Verifica rama = `main` (`git branch`)
  3. Imprime punto de retorno (`git rev-parse HEAD`) para rollback manual
  4. Carga `VT_COMMIT` en la plataforma (env var, service config, o build-arg si el CLI lo soporta)

**Después de desplegar:**
  1. Logs deben emitir `[build] commit=...` al arrancar (LOG, no `/health`)
  2. Ejecuta `pnpm vigilar` que compara `GET /api/v1/…` (identidad en respuesta o logs) vs `git rev-parse main`
  3. Falla roja si commit no coincide (timeout, no match, endpoint 404)

**NO:** Despliegues sin identidad; NO confíes en `imageDigest` o timestamps; NO dejes rollback manual sin guión

## Applies When

- Despliegue a producción (Railway, Vercel, cualquier plataforma)
- Cualquier ambiente donde otros usuarios dependen del código (staging, production)

## Does Not Apply When

- Desarrollo local (identidad obvia: `git status`)
- Contenedor de CI temporal (vive 5 minutos, no requiere identidad persistente)

## Materialized As

- **Script:** `scripts/desplegar-api.sh` con los 3 checks pre-deploy
- **Validator:** `scripts/vigilar-produccion.mjs` que:
  - Ejecuta `curl :3001/health` + parsea logs de Railway
  - Compara commit en vivo vs `git rev-parse main`
  - Marca VERDE si match, ROJO si timeout/mismatch/404
- **Config:** `apps/api/src/main.ts` emite `[build] commit=...` en bootstrap (STDOUT/logs, no endpoint)

## Severity

Alta — ocultamiento de versión en vivo causa:
- Debugging fallido (¿es el código viejo o nuevo?)
- Auditoría imposible (no sé qué corrió cuándo)
- Rollback manual sin certeza

## Confidence

HIGH — Defecto ocurrió, fue reproducido, se documentó (L-173..L-182), y verificación post-fix pasó.

## Supersedes

Ninguno (lección nueva).
