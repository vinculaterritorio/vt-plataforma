# G-V1.0-READINESS — corte 2026-09-15 — HEAD `8077e457c63c1bf56b3188f020c8d657966765e9`

## Veredicto

**NO-GO**

Suite autoritativa no ejecuta pasos (jobs 2–4 s, steps vacíos; bloqueo facturación #94). Vercel prod/preview rotos (#139). Secretos en historial Git **sin rotación acreditada** (#95). Branch protection no disponible en plan actual (HTTP 403 / P-11). C go-live lejos de ≥85%.

## Tres cifras

| Cifra | % | Base |
|---|---|---|
| **A. Construcción técnica** | **84%** | 31 controladores API; 49 migraciones SQL en `db/migrations`; superficie M01–M13 + admin + IA en código; shell dirección 40 en `main` |
| **B. Demostrado por pruebas** | **NO MEDIDO → techo 70%** | Actions: jobs autoritativos fallan sin steps (#94). Informe 15-09 citó 188/192 E2E; **esta pasada no re-ejecutó Playwright** (Docker/Actions). Contraste local: pares AA OK (`pnpm run check:contrast`) |
| **C. Preparación go-live** | **48%** | CORS `origin:true`+`credentials:true` ([apps/api/src/main.ts](apps/api/src/main.ts) L130–131); #139 OPEN; #95 NO ACREDITADO; protection 403; #67 sin smoke auth prod; `AUTH_DEV_LOGIN` false en compose/CI YAML |
| **Global ponderado** | **≈69%** | Ver tabla; penaliza C y B no medido |
| **Calidad** | **7,2/10** | Arquitectura alta; operación/seguridad baja |

Fórmula: `0.30×82 + 0.15×88 + 0.15×75 + 0.15×70 + 0.10×55 + 0.10×40 + 0.05×72 ≈ 69` (B=70 techo conservador sin corrida viva).

## Tabla dimensional

| Dimensión | Peso | Avance % | Nota /10 | Evidencia |
|---|---|---|---|---|
| Funcionalidad / producto E2E | 30% | 82 | 8,0 | Controladores needs/challenges/projects/agreements/funding/training/knowledge/matching/indicators-m10/…; SESSION L-126 flujo 40 |
| Backend, arquitectura y datos | 15% | 88 | 8,8 | 49 migraciones; RLS + `withTenantContext`; ADR-042 |
| Frontend, UX y diseño | 15% | 75 | 7,5 | Contraste AA OK 15-09; residuales índices nativos / convenios aplastados (capturas dueño); WIP local no en HEAD |
| Pruebas y QA | 15% | 70 | 7,0 | Run autoritativa `34896410013` failure, steps=[]; #94 |
| Seguridad, IAM y privacidad | 10% | 55 | 5,5 | CORS permisivo L130; #95; MFA no gestionable (by design hasta A6); P-16 |
| DevOps, despliegue y operación | 10% | 40 | 4,0 | #139 OPEN; vigilancia-produccion schedule failure recurrente; Railway «al día» no re-medido aquí |
| Gobernanza y trazabilidad | 5% | 72 | 7,5 | LEDGER/gates fuertes; doc rezagada vs código; Project incompleto (triaje L-125) |
| **GLOBAL** | 100% | **≈69%** | **7,2** | |

Comparación informe 15-09 (77% / C 55–60%): **C baja a ~48%** al re-medir bloqueos vivos; A alineada (~84%).

## Hallazgos P0 (máx 10)

| id | dimensión | hecho verificado | impacto go-live | ¿humano? |
|---|---|---|---|---|
| #94 | DevOps/QA | Jobs Actions concluyen failure en ~3s sin steps | Suite autoritativa inútil en CI | Sí (facturación) |
| #139 | DevOps | `Unable to find lambda for route: /admin/ai-usage`; www ≠ main | No hay release web | Eng |
| #95 | Seguridad | GEMINI (y otros) en historial; rotación no acreditada | Credenciales quemadas | Sí |
| CORS | Seguridad | `origin: true, credentials: true` main.ts:130-131 | Refleja origen arbitrario | Eng |
| P-11 | DevOps | `gh api …/protection` → 403 Pro required | No hay status checks obligatorios | Sí |
| #67 | QA/Ops | Sin smoke autenticado prod | C no certificable en www | Eng+humano |
| #71 | Contrato | OpenAPI 40/~198 rutas | Contrato ≠ runtime | Eng |
| MFA/A6 | Seguridad | Panel exige estados no_*; Auth0 definitivo abierto | MFA prod pendiente | Sí |
| Dual CTA / fixtures | QA | Informe 15-09: Carla platformAdmin, doble Registrar, H1 | Suite E2E roja si se corre | Eng (fixtures) |
| Doc↔código | Gobernanza | spec/gaps tras código (matching, M10, etc.) | Backlog mentiroso | Eng docs |

## Desalineación doc ↔ código (máx 5)

1. Matrices/gaps que aún hablan de «8/13 módulos sin código» vs 31 controladores presentes.
2. C-04 «workflows ausentes» vs workflows en `.github/workflows/` (sigue P-11).
3. OpenAPI #71: ~40 rutas documentadas vs ~198 Nest.
4. SESSION_STATE `main@e6d61a1` vs HEAD audit `8077e45` (L-126 docs).
5. P-20 Lucide «pendiente» vs dependencia real en package.json (hecho de facto).

## Fallos de suite vivos (clasificados)

| Fallo (informe 15-09 / código) | Clase | Estado 15-09 audit |
|---|---|---|
| Carla no es platformAdmin | fixture / seed | Spec `cuenta-y-seguridad.spec.ts` falla duro si `platformAdmin≠true` |
| Sección MFA no aparece | producto parcial / A6 | Spec exige `section[aria-labelledby=seg-mfa]`; si UI no pinta → fallo producto |
| Dos «Registrar necesidad» | producto o test | `m03-necesidades.spec.ts` exige `toHaveCount(1)` |
| H1 portada desalineado | fixture | Portada actual: «Las necesidades del territorio…»; tests deben citar ese texto |
| Verificación autoritativa | infra #94 | **confirmado** run 34896410013 |

## Backlog de cierre (congelar alcance)

1. **CI** — #94 humano; alinear fixtures E2E (Carla/CTA/H1); MFA documentado no fingido.
2. **Vercel #139** — eliminar o reubicar ruta `/admin/ai-usage` que rompe mapeo lambda.
3. **Hardening** — CORS allowlist; verificar AUTH_DEV_LOGIN false en Railway/Vercel; dueño rota #95.
4. **P-*** — P-11, P-05, P-03, P-16, A6, #94 (tabla dueño).
5. **OpenAPI** — slice V1 auth/session/needs/challenges/admin/agreements (#71).
6. **UX** — flex convenios; índices `@vt/ui`; matriz roles local.
7. **Cert E2E roles** — local `entrarComo`; prod bloqueado #67.
8. **Acta G-V1.0** GO/NO-GO.

## Objeción CONTRA

El 69% puede ser **pesimista en B**: el informe 15-09 ya midió 188/192 E2E y contraste AA; esta pasada no re-corrió Playwright por #94/Docker, así que castiga demostración que quizás sigue verde en local. Aun así, **C no puede subir** mientras #139 y #95 estén abiertos: declarar GO sería teatro.

## Qué no mediste

- Playwright E2E local completo (Docker Desktop / stack no levantado en esta sesión).
- `vercel build` local del #139 (se actúa sobre diagnóstico ya medido en issue).
- Railway SHA vs main.
- Rotación real de secretos en consolas Google/Auth0/Supabase.
- Smoke autenticado contra www (#67).
- Recuento exacto rutas OpenAPI vs Nest en esta pasada (se cita #71).

## Remoto y protección

- Origin: `https://github.com/vinculaterritorio/requerimientos.git`
- Branch: `main` @ `8077e45`
- Protection API: **403** «Upgrade to GitHub Pro…» (P-11)

## Prompt fuente

[gobernanza/PROMPT_AUDIT_V1_READINESS.md](../PROMPT_AUDIT_V1_READINESS.md)
