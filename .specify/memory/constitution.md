# VinculaTerritorio Constitution

## Core Principles

### I. Baseline congelado (definicion/ es sólo lectura)

`definicion/` es baseline congelado: no se edita jamás; las discrepancias se
derivan a `gobernanza/CONCILIACIONES.md`.

- **Regla comprobable:** ningún commit toca ficheros bajo `definicion/`; una
  discrepancia se lleva a conciliación, nunca se corrige editando el baseline.
- **Fuente:** `CLAUDE.md` — "definicion/ es baseline congelado: **no se edita
  jamás**; discrepancias → `gobernanza/CONCILIACIONES.md`."

### II. Jerarquía de fuentes (specs/ manda ante conflicto)

Las specs vigentes son las `S-###` que citan `VT-*`. Ante conflicto con
`definicion/`, manda `specs/` con la conciliación citada.

- **Regla comprobable:** toda spec que se aparte de `definicion/` nombra la
  conciliación correspondiente en `gobernanza/CONCILIACIONES.md`.
- **Fuente:** `CLAUDE.md` — "Specs vigentes: `specs/` (S-### citan VT-*). Ante
  conflicto con `definicion/`, manda `specs/` con la conciliación citada."

### III. organizationId jamás desde el cliente

El `organizationId` jamás viaja del cliente como autoridad (ADR-026). Cambiar
de contexto recalcula permisos ya autorizados; no otorga nuevos.

- **Regla comprobable:** ninguna ruta acepta `organizationId` del cliente como
  autoridad; la vista se revalida contra el servidor tras cada cambio de
  contexto.
- **Fuente:** `CLAUDE.md` — "El `organizationId` jamás viaja del cliente como
  autoridad (ADR-026)."

### IV. Guardar ≠ publicar

Guardar no es publicar. Toda pantalla que guarde algo enuncia en texto quién
puede verlo.

- **Regla comprobable:** todo flujo de guardado declara en la UI, en texto, el
  alcance de visibilidad del dato guardado.
- **Fuente:** `CLAUDE.md` — "Guardar ≠ publicar. Toda pantalla que guarde algo
  enuncia en texto quién puede verlo."

### V. Small-N

El umbral small-N vive sólo en `apps/api/src/common/small-n.ts` (k = 5 como
suelo). Una celda con menos del suelo no se publica, y cuando no hay dato el
valor es `null`, nunca 0.

- **Regla comprobable:** ninguna métrica expone una celda bajo el suelo k = 5
  ni muestra 0 por ausencia de dato (lleva `valor: null`).
- **Fuente:** `CLAUDE.md` — "El umbral small-N vive sólo en
  `apps/api/src/common/small-n.ts` (k = 5 como suelo). M-06, M-08 y M-12 llevan
  `valor: null` cuando no hay dato, nunca 0."

### VI. Cero dato sintético

Evidencia o silencio; cero dato sintético.

- **Regla comprobable:** ninguna demo, seed ni prueba presenta dato sintético
  como si fuera real; sin evidencia medida, el resultado se declara NO MEDIDO.
- **Fuente:** `CLAUDE.md` — "Evidencia o silencio; cero dato sintético".

### VII. WIP=1

WIP=1: una sola tarea activa por sesión. No se contestan las preguntas
P-01..P-26 del dueño.

- **Regla comprobable:** una sesión trabaja una sola pieza hasta entregarla o
  documentar su bloqueo; las preguntas P-01..P-26 se reservan al dueño.
- **Fuente:** `CLAUDE.md` y `AGENTS.md` — "WIP=1. No contestes P-01..P-26."

### VIII. Una sola suite pesada a la vez

Una suite pesada a la vez, impuesta por candado
(`scripts/candado-suite.mjs`, fichero `.vt-suite.lock`): `pnpm verify`,
`pnpm gate` y `pnpm e2e` se niegan con salida 75 si otra suite corre sobre el
mismo árbol. Antes de lanzar cualquier suite, `pnpm preflight`; sólo LISTO
permite probar.

- **Regla comprobable:** dos suites pesadas no corren en paralelo sobre el
  mismo árbol, y ninguna suite se lanza sin un preflight LISTO.
- **Fuente:** `CLAUDE.md` — "WIP=1 también para agentes: una suite pesada a la
  vez, y desde #301 lo impone un candado (`scripts/candado-suite.mjs`, fichero
  `.vt-suite.lock`): `pnpm verify`, `pnpm gate` y `pnpm e2e` se niegan con
  salida 75 si otra corre sobre el mismo árbol."

### IX. Producción sólo con orden explícita

«Toca producción» no es una autorización. Empujar `main` (despliega la web),
desplegar el API y migrar la base son tres actos; cada uno necesita su orden.
Nada se despliega ni se migra en producción sin orden explícita del dueño.

- **Regla comprobable:** empuje a `main`, `scripts/desplegar-api.sh` y
  migraciones sobre la base `vt` de producción ocurren sólo tras una orden
  explícita, uno a la vez y en el orden declarado.
- **Fuente:** `CLAUDE.md` — "«Toca producción» no es una autorización. Empujar
  `main` (despliega la web), desplegar el API y migrar la base son tres actos;
  cada uno necesita su orden."

### X. Todo cambio de producto pasa por el concilio

Cada gate de producto convoca el núcleo (SPEC · CODE · REVIEW · CONTRA) y los
tres especialistas. Si falta uno, el gate no cierra.

- **Regla comprobable:** ninguna pieza de producto se da por integrada sin un
  acta de gate con el núcleo completo y los especialistas convocados.
- **Fuente:** `AGENTS.md` — "Cada gate de producto convoca el núcleo (SPEC ·
  CODE · REVIEW · CONTRA) y los tres especialistas. Si falta uno, el gate no
  cierra."

### XI. CONTRA debe objetar

CONTRA construye el mejor argumento en contra y queda textual en el acta. Un
CONTRA que nunca objeta invalida el acta.

- **Regla comprobable:** toda acta de gate incluye la objeción textual de
  CONTRA; sin objeción registrada, el gate no cierra.
- **Fuente:** `AGENTS.md` — "CONTRA que nunca objeta invalida el acta."

### XII. El rol de membresía va atado al tipo de organización

El rol de una membresía va atado al tipo de su organización: empresa →
`representante_empresarial`; universidad → `gestor_institucional`; operador y
estado → `gestor_regional`. La regla vive en la base, en
`vt_rol_que_corresponde_al_tipo(text)` y sus disparadores sobre `membership`,
`need` y `organization`.

- **Regla comprobable:** una membresía nueva, un cambio de rol, de
  organización o de persona, y recuperar la vigencia de una membresía, exigen
  el rol que corresponde al tipo de la organización; una necesidad sólo se
  inserta o se muda en una organización `kind = 'empresa'`; y el tipo de una
  organización no cambia mientras tenga membresías sin revocar o necesidades.
- **Fuente:** `db/migrations/0085_rol_y_tipo_de_organizacion_van_atados.sql` —
  "empresa → representante_empresarial · universidad → gestor_institucional ·
  operador y estado → gestor_regional."

## Governance

Esta constitución no crea reglas nuevas: compila las que ya están escritas en
las fuentes citadas en cada principio, y esas fuentes siguen siendo las
autoridades. Si un principio y su fuente difieren, manda la fuente y la
constitución se enmienda.

- **Procedimiento de enmienda:** toda enmienda pasa por el mismo gate del
  concilio que un cambio de producto (Principios X y XI), con el motivo y la
  fecha registrados en la línea de versión de este archivo.
- **Política de versionado:** MAJOR si se elimina o redefine un principio de
  forma incompatible; MINOR si se añade un principio o se amplía una
  orientación; PATCH si es clarificación o corrección menor.
- **Revisión de cumplimiento:** cada gate revisa el cumplimiento de estos
  principios antes de cerrar; REVIEW veta el cierre si falta evidencia o se
  violó un invariante.

**Version**: 1.0.0 | **Ratified**: 2026-10-20 | **Last Amended**: 2026-10-20
