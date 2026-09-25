# Instrucción — seguir la revisión y cerrar lo que ya está medido

Hogar: `F:\Code\VT`. Fecha de la medición: 2026-09-25. WIP=1.
No abras épicas. VT-01..VT-16 están frenadas. No crees VT-17 en adelante.
No edites `definicion/`. No contestes P-01..P-27, A6, H-2 ni C-01.
No hagas push. No abras PR. No despliegues. No crees `.github/workflows`.
No escribas en el ledger que la auditoría quedó verificada.
No crees otro `VALIDACION_*.md`, `COMENTARIOS_GITHUB_*.md` ni `REPORTE_FINAL_*.md`.
Los comentarios del 25-09 ya están en las issues. No los copies otra vez.

Cero dato sintético. `organizationId` jamás del cliente. Nada de PII en logs ni en `audit_event.detail`. Guardar no publica.
No sigas VT-06, VT-03, VT-07 ni VT-08. El alta con territorio «San Carlos» guarda el nombre en `need.territory` y no escribe `commune_cut`. No vuelvas a nombrar esa columna en el `INSERT`. No exijas un CUT.

Ingreso de una persona: Chrome instalado, sin `--enable-automation` (`.cursor/playwright-mcp.json`). No reescribas el OAuth, ni `client_id`, ni el redirect, ni `AUTH_DEV_LOGIN`. No toques `apps/web/playwright.config.ts`. La suite e2e entra por `e2e/sesion.ts`.

## Qué no se cierra

Estas issues quedan abiertas. Un comentario nuevo sólo si mediste algo que el comentario del 25-09 no dice. No las contestes.

- #7 épica P-DECISION.
- #8 P-05. No inventes la diferencia entre admin y gestor de la ST. No cambies roles ni la UI de membresías.
- #9 P-11 y #10 P-12. No contrates ni simules GitHub Team. No importes workflows. La puerta local es `pnpm verify` y `pnpm gate`.
- #11 P-20. Lucide ya está en `packages/ui`. Ratificar es del dueño. No cambies de librería.
- #13 P-26. GORE, CORFO y SERCOTEC siguen siendo organizaciones. No añadas esos nombres al catálogo de roles.
- #14 P-27. No elijas Gemini ni Vertex. No actives una clave. GD-1b sigue bloqueado. No llames al proveedor.
- #15 A6. No crees un tenant Auth0. CODE-05 sigue bloqueado.
- #16 H-2 y #17 C-01. No rotes credenciales, no pegues secretos, no borres historia de git.
- Épicas #3, #4, #5 y #6. No se cierran mientras un hijo siga abierto o bloqueado.
- #21. No se cierra. Siguen en el dueño H-2, C-01 y el OK para mezclar #185. Mezclar a main despliega la web en Vercel y no el API (#70). No ejecutes el camino de producción.

## Qué sí resuelves, en este orden

### 1. El tipo que detiene `pnpm verify`

`pnpm verify` del 25-09 pasó el lint y se detuvo en tipos. Exit 1. Pruebas colectadas por esa puerta: 0. Los pasos de después son NO MEDIDO, no verdes.

El fallo está sólo en `apps/api/src/modules/auth/auth.controller.ts`, método `devLogin`:

- Línea 688, TS1016: `@Res() res: Response` es obligatorio y va después de `@Query("identity_id") identityId?: string`. El parámetro obligatorio va primero.
- Línea 699, TS2345: se llama `this.sessionService.createSession({ identityId, displayName, membershipId, organizationId })`. La firma real es `createSession(vtIdentityId: string, ttlSeconds?: number)` en `packages/auth/src/session.service.ts:185`. Después de comprobar que `identityId` existe, la llamada es `createSession(identityId)`.

No cambies el flujo de Google. No añadas un mock. No muevas `AUTH_DEV_LOGIN`. Cuando el archivo compile, corre `pnpm --dir apps/api exec tsc --noEmit` y después `pnpm verify` desde la raíz.

### 2. La ruta que la prueba de políticas ya nombró

`politicas-cableadas.test.ts` falló el 25-09 con estas rutas sin `@RequirePolicy`:

- `GET /api/v1/api/v1/metrics`
- `POST /api/v1/api/v1/metrics`
- `GET /api/v1/auth/dev-login`

`apps/api/src/main.ts` ya hace `setGlobalPrefix("api/v1")`. `apps/api/src/controllers/metrics.controller.ts` declara `@Controller("api/v1/metrics")` y está registrado en `apps/api/src/app.module.ts`. El prefijo queda duplicado.

Ese controlador, además, responde cifras escritas a mano (`total_needs: 12`, `total_challenges: 8`, `total_users: 5`) y un umbral «menor que 5». P-16 no fijó umbral. No añadas `@RequirePolicy` para dejar esas cifras vivas. Quita el controlador del módulo, o deja de servirlo, de modo que la ruta no exista. No publiques un total inventado. No loguees `organizationId`.

`dev-login` no es una ruta de dominio con política de necesidad. `sin-entrada-de-desarrollo.test.ts` también falló: léelo y deja la ruta incapaz de crear una sesión cuando `entradaDeDesarrolloHabilitada()` es falso. No borres la prueba para pintarla de verde.

Vuelve a correr `politicas-cableadas.test.ts` y `sin-entrada-de-desarrollo.test.ts`.

### 3. Cerrar #99

El síntoma de #99 ya está corregido en `apps/api/src/controllers/capabilities.controller.ts`: sin `onlyMine=true` la respuesta no lleva `X-Total-Count` y no se calcula el total. `onlyMine=true` sigue informando el total de la casa propia. No se inventó umbral. No se cuentan personas. No se loguea la cifra.

No esperes a que alguien fije el umbral de P-16 para cerrar este síntoma. No escribas un número mínimo.

Corre de nuevo la prueba «el listado de capacidades dice CUANTAS hay» en `apps/api/src/capacidades-http.test.ts`. Si pasa y el caso sin `onlyMine` sigue afirmando que la cabecera es null, cierra #99 citando archivo, prueba, comando y resultado. Si falla, no la cierres: pega el fallo y arréglalo.

### 4. Los 29 fallos de la API, uno por uno

`pnpm --dir apps/api test` del 25-09: 1455 colectadas, 1399 pasaron, 29 fallaron, 27 skipped, 118 ficheros, exit 1.
`pnpm --dir apps/web test`: 535/535, 52 ficheros, exit 0.

No los trates como un solo arreglo. Para cada fallo anota una de tres clases y actúa sólo en la primera.

Clase A — defecto de código, sin decisión humana. Se corrige y se vuelve a correr esa prueba.
Clase B — la base compartida `vt_dev` ya tiene la fila. `admin-memberships.test.ts` caso (3) recibió 409 donde esperaba 201, y el (4) recibió 404. No borres membresías para forzar un 201. Cita la fila y el status. No reimplementes el alta.
Clase C — bloqueada por una issue de la lista «qué no se cierra». Se deja abierta.

Medidos el 25-09 y todavía sin clasificar en código: `e2e-flujo-principal.test.ts`, `m03-ciclo-del-desafio-http.test.ts`, `membresia-pendiente.test.ts`, `personas-asignacion-http.test.ts`, `reuniones-http.test.ts` y `substitution.service.test.ts` revientan con `new row violates row-level security policy for table "audit_event"` dentro de `enTransaccion` en `apps/api/src/pruebas/migrador-con-tenant.ts`. No desactives RLS para que la limpieza pase. Si el rol de la prueba no puede escribir `audit_event`, el arreglo es usar el rol que la política ya permite, no quitar la política.

`contrato-openapi.test.ts` y `openapi-contract-smoke.test.ts` dicen que hay operaciones servidas que el contrato no declara. No generes un OpenAPI nuevo desde el código en esta pasada. Lista las rutas en un comentario de #6.

`ai.test.ts` falla con `Cannot read properties of undefined (reading 'checkRequestLimit')`. No llames a Gemini. Si el método no existe en el cliente que la prueba construye, corrige el doble de prueba o el adaptador para que no lea una propiedad ausente. No inventes consumo.

`bootstrap.test.ts` (cuatro casos LEARN-011) no vio los `console.log` de arranque. Léelos antes de cambiar el formato del log. No imprimas la URL con contraseña. No pongas `PGSSLMODE=disable` en código para contentar el test.

### 5. Volver a medir la puerta

Cuando los puntos 1 y 2 compilen, corre `pnpm verify` desde la raíz, sin `--seguir` y sin retries de Playwright.

Comenta en #4, con lo que esa corrida haya hecho de verdad:

- qué paso pasó;
- cuál falló, con archivo y código de error;
- cuál no arrancó: eso es NO MEDIDO;
- cuántas pruebas colectó cada paso de test que sí arrancó.

No cierres #4. T-12 no se implementa.

Comenta en #6 sólo el recuento nuevo de `pnpm --dir apps/api test` y `pnpm --dir apps/web test` si lo volviste a correr. CODE-05 sigue en #15. CODE-06 sigue en #9 y #10.

## Hecho sólo si

- #8 #9 #10 #11 #13 #14 #15 #16 #17 y las épicas #3 #4 #5 #6 #7 siguen abiertas.
- #99 está cerrada con la prueba de `X-Total-Count` en verde, o sigue abierta con el fallo pegado. No queda «a la espera de un umbral».
- `pnpm verify` pasó de tipos, o el comentario de #4 cita el error nuevo. No vale repetir el TS1016/TS2345 sin haber tocado `devLogin`.
- `GET /api/v1/api/v1/metrics` ya no responde cifras inventadas.
- El alta con «San Carlos» sigue guardando el nombre en `territory`.
- No hay workflows nuevos, ni deploy, ni push, ni un documento de validación nuevo.
