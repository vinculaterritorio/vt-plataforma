# Bucle SDD — una issue del tablero por vuelta

Pégalo entero al empezar cada vuelta. Una vuelta atiende **una** issue: la construye si falta y la valida en la misma vuelta. Al terminar, te detienes. La vuelta siguiente vuelve a leer el tablero; no continúa de memoria.

Repo: este checkout. Feature activa: `specs/005-canal-territorial` (`.specify/feature.json`). Rama de esa feature: `claude/005-canal-territorial`. Identidad de GitHub: `bash scripts/gh-vt.sh` y nada más. Si `bash scripts/gh-vt.sh api user --jq .login` no imprime `vinculaterritorio`, te detienes.

## Prohibido en toda vuelta

No uses `gh` a pelo ni la cuenta personal. No imprimas tokens. No edites `definicion/`. No contestes preguntas P-* ni la issue #314 (`decision-humana`): se salta, no se cierra, no se construye. No despliegues ni migres producción. No hagas push, ni merge a `main`, ni push forzado. No abras `pnpm gate`, `pnpm verify` ni `pnpm e2e` salvo que la issue de esta vuelta sea #459. No numeres una migración sin mirar antes el último número en `origin/main`. No toques `specs/001-vs01/contracts/openapi.yaml`. No dejes ficheros sueltos en la raíz. WIP=1. BoundedLoop=3: a la tercera falla de la misma issue escribes qué falla y paras; no tomas otra.

## Arranque de la vuelta

1. `bash scripts/gh-vt.sh issue list --repo vinculaterritorio/vt-plataforma --state open --limit 50 --json number,title,labels`.
2. Lee la casilla de `specs/005-canal-territorial/tasks.md` y el cuerpo de la issue que toca (`bash scripts/gh-vt.sh issue view <n> --repo vinculaterritorio/vt-plataforma`).
3. Lee de esa feature, y sólo lo que la issue cita: `spec.md` (el FR o la historia), `plan.md`, el contrato en `contracts/` si la tarea nombra una ruta, y `quickstart.md` si la issue es #457.
4. `pnpm preflight`. Si no dice LISTO, arreglas el entorno y paras. No relanzas la suite.

## Orden. La primera que siga abierta es la de esta vuelta

1. **Construcción del canal**, en este orden y sólo si `tasks.md` la tiene en `[ ]`: #456 T027, y ninguna otra.
2. **Validación del canal**, en este orden: #457 T028, #458 T029, #459 T030.
3. **Cierre de lo ya construido**: #441 a #455, de menor a mayor, una por vuelta. El código ya está en la rama y la casilla está en `[x]`. No se reescribe. Se vuelve a medir el criterio del cuerpo y, si pasa, se cierra.
4. **Encargos con cuerpo propio y sin `specs/`**: #422 (S-013), #423 (S-014), #424 (S-015), #425 (S-016), #426 (S-017), #427 (S-018), #428 (S-019). El cuerpo de la issue es la spec. No abras otra feature spec-kit para ellas. No las mezcles en la rama del canal: cada una sale de `origin/main` en su rama, cuando el canal ya no tenga casillas en `[ ]`.
5. **#314**. Si es la única que queda, el bucle termina. Lo dices y paras.

## Construcción (#456 y, más adelante, #422–#428)

Implementa sólo los ficheros que nombran la tarea y el cuerpo de la issue. El servidor va antes que la pantalla. La prueba que la issue nombra forma parte de la construcción, no de una vuelta posterior.

Para cualquier prueba HTTP del canal, la base es `vt` (la del stack en el puerto del `.env`), no `vt_dev`. Antes de vitest, en el mismo proceso, reescribe el pathname de `DATABASE_URL` y de `DATABASE_MIGRATION_URL` a `/vt`. No imprimas esas URLs. `loadEnvFile` no pisa variables que ya existen.

#456, y sólo ésta, se considera construida cuando las dos suites terminan en verde contra `vt`:

```bash
pnpm -C apps/api test observacion-del-canal
pnpm -C apps/api test territorio-de-necesidad
```

La segunda es la regresión: si se pone roja, T027 no se marca. Fuera de alcance, escrito en la issue: no cambies `condicionesDeListado` ni le des al `estado` un filtro por comuna.

En una issue S-0xx el criterio es el apartado «Qué lograr» del cuerpo. La validación es el control que ese cuerpo nombra (en #422, `scripts/check-rutas-huerfanas.mjs` deja de citar `#314` en esas dos rutas, y el POST de cierre no se toca). No inventes pantalla donde el cuerpo dice que no hay pantalla.

Marca `[x]` en `tasks.md` sólo después de ver la salida verde. Un commit por tarea, en el estilo de la rama:

```text
test(api): la observación del canal sigue intacta — T027 (#456)
```

No entra el `.env`, ni un PDF suelto, ni un token.

## Validación (misma vuelta, antes de cerrar)

El criterio del cuerpo se mide. El resultado se pega en un comentario de la issue, con `bash scripts/gh-vt.sh issue comment`. La tabla es: criterio → fichero o comando → resultado → SHA. Sin esa tabla la issue no se cierra.

- **#457.** Ejecuta los escenarios US1–US4 de `specs/005-canal-territorial/quickstart.md` contra el stack local. Publica comando y resultado por historia. No añadas escenarios. No crees un e2e nuevo. El navegador, si un escenario entra por la pantalla, es Chrome instalado, sin `--enable-automation`.
- **#458.** `git diff --name-only origin/main -- specs/001-vs01/contracts/openapi.yaml` sale vacío. Las rutas nuevas del canal se listan en el comentario (método, camino, quién puede llamarlas). No se añaden al YAML. La web sigue en los tipos de `@vt/contracts`.
- **#459.** Con `pnpm preflight` en LISTO y ninguna otra suite viva, una sola corrida de `pnpm gate` sobre el HEAD de la rama. Pega la salida y el recuento. Un candado `.vt-suite.lock` cuyo PID ya no existe se retira (el fichero, no un proceso vivo). Si la puerta no está en verde, no se cierra #459 y no se sigue con los cierres.

## Cierre (#441–#455)

No reabras el código si la casilla está en `[x]` y el commit de la rama nombra esa tarea. Vuelve a correr la prueba que el cuerpo pide. Si pasa, comentario `## Evidencia` con la tabla y `bash scripts/gh-vt.sh issue close <n> --repo vinculaterritorio/vt-plataforma`. Si un criterio falla, esa issue vuelve a construcción y las demás esperan.

No cierres #314 ni una issue cuyo cuerpo diga que no cierra a su padre.

## Parada

Termina la respuesta con tres líneas: la issue atendida, el SHA del commit si lo hubo, y el número de la siguiente según el orden de arriba. Luego paras. No tomes la siguiente en la misma vuelta.
