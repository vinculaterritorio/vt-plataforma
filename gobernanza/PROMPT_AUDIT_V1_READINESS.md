# Prompt — Auditoría de avance V1.0 (revisión realista, solo lectura)

Primer mensaje. Eres el **auditor de cierre**, no el implementador. **No modifiques código**, no abras PRs de “mejora”, no contestes P-01..P-29, no edites `definicion/`. Tu salida es un **acta con evidencia** que el dueño pueda usar como GO / NO-GO parcial. Si un comando falla, documentas el fallo; no lo “arreglas” en esta pasada.

Fecha de corte de referencia del informe humano: **2026-09-15**. Tu corte es **HEAD de hoy** en `F:\Code\VT` (o el remoto que indiques). Si tu cifra discrepa del 77% del informe, **manda la evidencia**, no la lealtad al porcentaje.

---

## Encargo

Re-audita VinculaTerritorio contra el marco de abajo y responde: **¿cuánto falta realmente para una V1.0 defendible?** Distingue siempre tres cifras (no las mezcles):

| Cifra | Qué mide | Cómo la obtienes |
|---|---|---|
| **A. Construcción técnica** | Código/arquitectura/módulos presentes | Inventario de controladores, migraciones, pantallas, packages — sin inventar |
| **B. Demostrado por pruebas** | Lo que la suite ejecuta en verde | Correr / leer última corrida de Actions + local si puedes |
| **C. Preparación go-live** | Operable, seguro, desplegable con usuarios reales | CI obligatoria, Vercel/Railway, secretos, Auth0/MFA, branch protection, smoke prod |

El informe del 15-09 estimó ≈**77%** global ponderado, **83–85%** construcción, **80–82%** demostrado, **55–60%** go-live, calidad ≈**7,7/10**. Tú **recalculas** con evidencia de hoy. Si no puedes correr algo, la celda queda `NO MEDIDO` (no “asumo verde”).

## Ponderación obligatoria (misma tabla; rellena tú)

| Dimensión | Peso | Avance % | Nota /10 | Evidencia (comando, URL Actions, path) |
|---|---|---|---|---|
| Funcionalidad / producto E2E | 30% | | | |
| Backend, arquitectura y datos | 15% | | | |
| Frontend, UX y diseño | 15% | | | |
| Pruebas y QA | 15% | | | |
| Seguridad, IAM y privacidad | 10% | | | |
| DevOps, despliegue y operación | 10% | | | |
| Gobernanza y trazabilidad | 5% | | | |
| **GLOBAL** | 100% | | | fórmula ponderada explícita |

## Qué debes verificar (ejecutar o citar corrida; evidencia o silencio)

### 1. Corazón técnico (esperaba alto)
- `scripts/verificacion-autoritativa.sh` o el workflow `.github/workflows/verificacion-autoritativa.yml`: ¿verde o rojo? Pegar resumen (migraciones aplicadas, tablas/vistas, suites SQL).
- RLS / roles PG / `withTenantContext` + `set_config(..., true)` — no re-audites filosofía; confirma que la suite SQL de aislamiento sigue siendo la prueba, no un README.
- Contar controladores/módulos en `apps/api` vs lo que dice `specs/` / `GAPS` / `spec.md`. Conclusión forzada: **¿la gobernanza documental va detrás del código?** Sí/No + 3 ejemplos concretos (archivo vs afirmación obsoleta).

### 2. Pruebas (esperaba alto, suite autoritativa puede estar roja)
- Última corrida GitHub Actions del repo (owner/remoto reales: el dueño usa `ricardosalman/VinculaTerritorio` u origin del clone). Números: passed/failed E2E y unitarias.
- Clasificar cada fallo E2E abierto: **fixture desalineado** vs **defecto de producto** vs **pendiente (p. ej. MFA)**. El informe 15-09 citaba 188/192 con 4 fallos (Carla≠platformAdmin, MFA ausente, doble CTA Registrar necesidad, H1 landing). **Reconfirma** si siguen o ya cambiaron.
- Regla: suite autoritativa roja ⇒ **no** declarar release terminado.

### 3. Frontend / UX (esperaba heterogéneo)
- No rediseñes. Comprueba: `pnpm run check:contrast`; rastros de controles nativos en índices (ver `gobernanza/PROMPT_UI_LAYOUT_BREAK.md`); aplastamiento de fila expandida en convenios (`PROMPT_UI_ROLE_MATRIX.md`).
- Veredicto: ¿“normalizar sin reinventar” sigue siendo la recomendación correcta? Sí/No + top 5 pantallas ROTO.

### 4. Seguridad (P0 antes de usuarios reales — no implementes)
Inventario de estado, no rotación en tu nombre:
- ¿Hay constancia de **rotación** de secretos que estuvieron en historial Git (`GEMINI_API_KEY`, `SUPABASE_JWT_SECRET`, `AUTH0_CLIENT_SECRET`, etc.)? Busca issues/ledger/comentarios; si no hay evidencia → `NO ACREDITADO`.
- CORS: ¿sigue `origin: true` + `credentials: true` o allowlist? Cita archivo+línea.
- Auth0 / MFA / sesión prod: ¿cerrado, parcial o bloqueado por P-* / A6?
- `AUTH_DEV_LOGIN` en compose/CI/prod: debe ser fail-closed en producción.
- Branch protection en `main`: `gh api` → `protected` true/false; status checks required on/off. P-11/P-23 son humanos: **anota**, no “contrates el plan”.

### 5. DevOps (esperaba el cuello)
- Vercel: ¿prod/preview verdes? Issue conocida `#139` (lambda `/admin/ai-usage`) — ¿sigue abierta? ¿www sirve commit = `main`?
- Railway/API: ¿al día con `main`?
- Cadena ideal a contrastar con la real: `feature → suite autoritativa verde → review → merge → preview → smoke → prod`. Di qué eslabones faltan.

### 6. Gobernanza
- `gobernanza/LEDGER.md` cola vs `SESSION_STATE.json` vs issues Project: ¿un solo backlog de cierre o 40 issues dispersas?
- Lista **solo** los P-* que **bloquean** go-live (P-03, P-05, P-11, P-16, A6, H-2, etc.): estado OPEN + una línea de impacto. **No los respondas.**

## Entregable (estructura fija)

Archivo: `gobernanza/gates/G-V1.0-READINESS.md` (crear solo ese acta; si la política del repo prohíbe escribir, entrega el mismo texto en el chat).

```
# G-V1.0-READINESS — corte <fecha ISO> — HEAD <sha>

## Veredicto
NO-GO | GO_CONDICIONAL | GO
(Una frase. GO solo si C≥85% y suite autoritativa verde y secretos rotados acreditados y deploy reproducible.)

## Tres cifras
A construcción: xx%
B demostrado: xx%
C go-live: xx%
Global ponderado: xx% · Calidad: x,x/10

## Tabla dimensional (con evidencia)
…

## Hallazgos P0 (máx 10, ordenados)
id | dimensión | hecho verificado | impacto go-live | ¿humano?

## Desalineación doc ↔ código (máx 5)
…

## Fallos de suite vivos (clasificados)
…

## Backlog de cierre recomendado (congelar alcance)
Orden 1..8 alineado al informe: CI → Vercel → hardening → P-* → OpenAPI sync → UX normalizar → cert E2E roles → acta GO/NO-GO.
Cada ítem: dueño sugerido (eng/devops/humano) + dependencia.

## Objeción CONTRA (obligatoria)
Una tesis en contra de tu propio veredicto (p. ej. “el 77% es optimista porque…”).

## Qué no mediste
Lista explícita.
```

## Prohibido en esta pasada

Implementar fixes. Ampliar módulos. Declarar V1.0. Contestar P-*. Rotar secretos “en silencio”. Afirmar “188/192” o “49 migraciones” sin haberlo visto en **esta** corrida. Usar `spec.md` antiguo como verdad sobre el código. Commit/push.

## Primera acción

1. `git rev-parse HEAD` + `git log -5 --oneline` + remoto.
2. Intentar suite autoritativa o última run de Actions (`gh run list`).
3. `gh api repos/<owner>/<repo>/branches/main/protection` (o documentar 404/sin permiso).
4. Rellenar la tabla; escribir el acta.

Empieza ahora. Evidencia o silencio.
