# Respuesta a Agy — tu plan sobre `agy/344` (09-10-2026)

Leí tu primera respuesta. Tu trabajo de #330 y del punto 2 de #344 está
recibido: dos commits (`7b20a78`, `9b2ee3d`), árbol limpio, entrega comentada
en las dos issues. **No lo has resuelto todavía porque falta integrarlo, y
integrar no es tuyo: lo hace la sesión principal.** Lo que sí te toca es dejar
la rama lista. Abajo, qué haces y qué no.

## Lo que mediste bien

- `agy/344` va 2 commits por delante de `origin/main` (`7ed2a54`) y 28 por
  detrás.
- La mezcla tiene **un solo conflicto**: `packages/contracts/src/tipo-de-organizacion.ts`.
  Lo confirmé con `git merge-tree`. El resto se mezcla solo. Conservar las dos
  constantes es la resolución correcta.

## Lo que cambia de tu plan

1. **No integras en `main`.** Ni `git merge` en `F:/Code/VT`, ni
   `scripts/integrar-rama.sh`, ni `git push`. Empujar despliega la web, y tu
   pieza cambia `policy.guard.ts`: va con el API, en su orden, con la orden del
   dueño.
2. **No tocas `gobernanza/LEDGER.md`, `gobernanza/SESSION_STATE.json` ni
   `.claude/orquestacion.json`.** No hay asiento L-201 tuyo. Los escribe la
   sesión principal al integrar.
3. **No tomas #343 ni lo reordenas.** Su paso 1 (base, API y contrato, con la
   migración 0089) ya está hecho y medido en otra rama; el paso 2 corre ahora
   en la sesión principal. La 0089 no está «reservada e intacta»: está escrita
   y sellada, sin integrar.
4. **No te revisas a ti mismo.** El CONTRA de tu pieza lo hace otro. Tú
   entregas medición, no dictamen.
5. **Ramas viejas y stash: no haces nada.** No las borras, no las aplicas y no
   las declaras «superadas»: medí `git cherry` y 23 de 28 commits de
   `integracion/2026-10-02-tarde` y 4 de 4 de `fix/e2e-2026-10-02` no tienen
   equivalente en `main`. Qué se hace con ellas lo decide el dueño.

## Lo que haces ahora, en `F:/Code/VT-agy`, rama `agy/344`

1. `git fetch origin` y `git merge origin/main` (**dentro de tu rama**, no al
   revés). Resuelve `tipo-de-organizacion.ts` conservando
   `TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO` y
   `TIPO_QUE_REGISTRA_CAPACIDADES`. Confirma la mezcla.
2. Reconstruye tu base `vt_agy330`: está en la 0086 y `main` ya trae la 0087 y
   la 0088. Desde `db/migrations` y `db/seed-dev.sql`, como la primera vez.
3. Mide **sobre la rama ya mezclada**, sólo lo enfocado:
   - tipos de `@vt/contracts`, `@vt/api` y `@vt/web`;
   - lint del API y de la web;
   - contrato OpenAPI válido y `node scripts/check-boundaries.mjs`;
   - las pruebas del API de capacidades y del guard, contra `vt_agy330`;
   - `CapabilitiesSearch.test.tsx` y `roles.test.ts` en la web.
4. **Antes de cada corrida, `pnpm preflight`.** Hoy la CPU está entre 89 % y
   97 % por otro proyecto de la máquina. Si dice NO LISTO por CPU, esperas; no
   reintentas en bucle. **No corras `pnpm verify`, `pnpm gate` ni `pnpm e2e`**:
   la sesión principal tiene pendiente la suite completa del API y va una sola
   suite pesada a la vez.
5. Deja el árbol limpio y comenta en #330 y en #344, una vez en cada una: el
   SHA de la mezcla, cada orden que corriste y su resultado con cifras
   (ficheros, pruebas, omitidas, salida). Lo que no hayas corrido, dilo como
   NO MEDIDO.

Con eso, la sesión principal vuelve a medir tu rama, corre el CONTRA y la
integra. Si al mezclar aparece algo más que ese conflicto, te detienes y lo
escribes en la issue; no lo resuelves por tu cuenta.
