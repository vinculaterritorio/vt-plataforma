# Corrida 2026-10-20 — Canal territorial: T010 y T011 (US1 casi completa)

Rama: `claude/005-canal-territorial` (sin empujar, sin PR). Spec: `specs/005-canal-territorial`. No se cierra #314.

## Qué quedó hecho hoy

| Tarea | Issue | SHA | Qué quedó |
|---|---|---|---|
| T010 | #439 | `8afe62fb` | `apps/api/src/canal-formulario-territorial-http.test.ts`: 19 pruebas HTTP (201 con atribución de sesión y `origin='canal_formulario'`; 400 por comuna/sector/correo ausentes o fuera de catálogo; 403 universidad; 404 indistinguible FR-010; idempotencia; deseo guardado con `visibility='private'`; texto verbatim SC-002). Hallazgo en la corrida: la limpieza de `idempotencia-http.test.ts` chocaba con `need_idempotencia_need_id_fkey` (FK de la 0123 sin CASCADE) — regresión de T009 que esa suite no había vuelto a correr; corregida en el mismo commit. |
| T011 | #440 | `151ec039` | Página `/canal-territorial/nueva` + `services/canal-territorial.ts`; `SelectorRegionComuna` extraído de `NeedForm` (modo `alta`/`edicion`, usado por ambos); `Idempotency-Key` fija por envío (`apiClient.postConIdempotencia`); 404 sin fuga de existencia (`canUseCanalTerritorial`, rol y tipo atados); `GET /territorio/sectores` sirve el catálogo `need_sector` (sin hardcoding en el cliente). |

Casilla `[x]` marcada en `tasks.md` hasta T011. Checkpoints corridos: T001, T007, (T010/T011 no son checkpoint).

## Verificación de hoy (todo verde)

- `pnpm -C apps/api test canal-formulario-territorial`: 19/19.
- Regresión API: `need.service.test.ts` + `idempotencia-http` + `idempotencia-respuesta-propia` + `rol-y-tipo-de-organizacion-http` + `practicas-postulante-http`: 95/95.
- Web: `tsc --noEmit` 0 errores; `eslint` 0; `next build` OK; `vitest` (NeedForm 15, needs/new 23, roles, territorio, api.errores, api.rotacion): 109/109.
- Smoke HTTP contra `vt_api` reiniciado: `GET /territorio/sectores` → 200 con los 6 sectores ordenados en español.
- `pnpm preflight` LISTO antes de cada suite.

## Estado del tablero (proyecto PVT_kwHOEwV7jM4Biv8r)

T001–T011: issues #430–#440 cerradas, Status Done. T012 (#441) y siguientes: Status Todo.

## Mañana: por dónde sigue

1. **T012 (#441)** — checkpoint de US1: recorrido en navegador (Chrome, sin `--enable-automation`) con el gestor (Carla …033 / org …006): alta en menos de tres minutos (SC-001), borrador visible con el texto tal cual (SC-002), evidencia antes/después. Al terminarla: ejecutar `speckit-converge` (lee `.cursor/skills/speckit-converge/SKILL.md`); por cada tarea nueva que agregue, crear issue con `bash scripts/gh-vt.sh`, mención a #314, Status Todo, sin construirla.
2. Fase US2 (T013–T017): controlador `canal-territorial.controller.ts`, `GET /canal-territorial/borradores`, `POST /needs/:id/validacion`, política de conversión para el mandato, página de validación. Migración nueva para `canal_carga` no aplica hasta US3.
3. Después US3 (T018–T023, carga de archivo), US4 (T024–T027) y cierre (T028–T030; `pnpm gate` sólo en T030).

Mapa tarea→issue: T001→#430 … T030→#459 (consecutivas). PVTI de cada issue: `gh project item-list 1 --owner vinculaterritorio --limit 500 --format json`.

## Datos operativos que no hay que redescubrir

- **Bases**: `.env` apunta a `vt_dev`; el contenedor `vt_api` corre contra `vt`. Pruebas vitest usan `vt_dev`; acuñar sesiones HTTP contra `vt` con la URL de `docker exec vt_api printenv DATABASE_URL` reescrita a `127.0.0.1:55432`.
- Corpus: Carla …033 (membresía …017, org …006 territorial, CUT 16101), Rodrigo …032 (…014, …004 empresa), María …031 (…011, …001 universidad).
- `pnpm verify:quick` falla siempre en esta rama por `SESSION_STATE.json` (`rama: main`) — fallo conocido, NO se arregla tocando ese archivo; usar tsc/lint directos.
- Tras cambiar código del API: `docker restart vt_api` y esperar health 200 (tsx watch no recarga fiable).
- Borrado de needs con idempotencia: `need_idempotencia` antes que `need` (FK sin CASCADE, RLS FORCE: con inquilino fijado).
- Regla vigente: una sola suite pesada a la vez; `pnpm preflight` LISTO antes de suites; nada de producción.

## Pendientes conocidos (decisiones tomadas, no reabrir sin causa nueva)

- El selector del formulario del canal no preselecciona Ñuble (FR-014 «la región parte en Ñuble»): arranca en cascada como NeedForm. Detalle de piloto a iterar cuando lo pida el dueño.
- `GET /territorio/sectores` no está aún en el contrato OpenAPI; T030 (openapi intacto) decidirá su registro.
- La exigencia de completitud del alta del canal (comuna+sector+correo) vive en `crearNecesidad` (T010); el guardado progresivo del borrador no la aplica.
