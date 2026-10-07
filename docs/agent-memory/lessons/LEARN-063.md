---
id: LEARN-063
date: 2026-10-07
task: "Integrar la rama agy/345 (#345) a origin/main sin empujar #333, que estaba en el main local"
component: "scripts/integrar-rama.sh, git worktree, shell"
type: LESSON
memory: procedimental
title: "Un git destructivo tras un punto y coma corre en el árbol equivocado si el cd anterior falló"
status: ACTIVE
confidence: HIGH
tags: [git, worktree, shell, integracion, orquestacion, windows]
symptoms:
  - "Automatic merge failed en un merge que debía ser limpio"
  - "git diff --stat muestra ficheros que la rama no toca (db/tests, gobernanza, packages/contracts)"
  - "fatal: 'F:/Code/VT-integra-agy' already exists"
  - "error TS1185: Merge conflict marker encountered"
references:
  - scripts/integrar-rama.sh
  - .claude/skills/integrar-rama/SKILL.md
  - gobernanza/LEDGER.md
supersedes: []
relations:
  related_to: [LEARN-050, LEARN-053]
---

# Un git destructivo tras un punto y coma corre en el árbol equivocado si el cd anterior falló

## Observation

El 07-10-2026 el `main` local llevaba #333 sin empujar a propósito (empujarla antes de desplegar el API
dejaba a las empresas sin poder registrar necesidades). Para llevar a producción la rama de Agy sin
arrastrar #333, el supervisor la fusionaba sobre `origin/main` en un `git worktree` aparte. La primera
vez salió bien. La segunda, la línea tenía esta forma:

    cd principal && { [ -d "$W" ] && git worktree remove --force "$W"; git worktree add "$W" origin/main; } && cd "$W" && echo … && git diff … | grep … ; git merge --no-ff agy/345 … ; pnpm install … ; (cd apps/web && tsc && vitest)

`git worktree remove` había dejado la carpeta la vez anterior (en Windows, con `node_modules` dentro),
así que `git worktree add` falló con «already exists». La cadena de `&&` se cortó ahí y **el `cd "$W"` no
ocurrió**; pero el `git merge` iba detrás de un `;`, que no pregunta si lo anterior falló. Corrió en el
directorio en que el shell estaba: el árbol principal. Resultado: un merge con tres conflictos encima
del `main` local con #333, y después `pnpm install` y la suite, también ahí.

## Evidence

- Salida de la orden: `fatal: 'F:/Code/VT-integra-agy' already exists`, `Automatic merge failed`, un
  `diff --stat` de 103 ficheros con `db/tests/…` y `gobernanza/…` (la rama sólo tocaba `apps/web`), y
  `error TS1185: Merge conflict marker encountered`.
- Nada se empujó. Se deshizo con `git merge --abort`; el árbol volvió a `99f2a62`, limpio. Coste: unos
  cinco minutos. El paso siguiente de aquella secuencia, en la orden posterior, era un `git push`.
- Las señales estaban en la salida de la misma orden. La vez anterior en que `worktree remove` dejó la
  carpeta, nada lo dijo.

## Lesson

El error no fue un comando mal escrito: fue **confiar en que un `cd` había ocurrido** y encadenar detrás
órdenes que escriben, con un separador que no comprueba nada. Un `;` convierte «haz esto ahí» en «haz
esto donde estés». Y un árbol aparte con nombre fijo es una trampa en Windows, donde retirarlo puede
dejar la carpeta.

Lo que lo habría evitado, cualquiera de las tres cosas: `set -e`; comprobar `git rev-parse
--show-toplevel` antes de la primera orden que escribe; o no reutilizar el nombre de la carpeta.

## Rule

1. Integrar una rama se hace con `bash scripts/integrar-rama.sh` (skill `integrar-rama`), no con una
   línea armada a mano. El guion lleva `set -euo pipefail`, usa un árbol aparte de nombre único, se
   niega a seguir si no está dentro de él, no toca el árbol principal y se limpia solo.
2. A mano, una orden que escribe en git (`merge`, `push`, `reset`, `checkout`, `commit`, `stash`) o que
   instala **no va detrás de un `;`** cuando depende de un `cd` anterior. Va con `&&`, o en un guion con
   `set -e`, y precedida de una comprobación de dónde se está.
3. Si la salida de una orden no cuadra con lo esperado, se para ahí: se mira en qué directorio corrió
   antes de escribir la siguiente.
4. Mientras el `main` local lleve trabajo sin empujar, **todo** lo que vaya a `origin/main` pasa por un
   árbol aparte. El árbol principal no es sitio para fusiones de prueba.

## Confidence Justification

HIGH: el fallo se reprodujo y se entiende línea por línea; el guion que lo impide se ejercitó en cuatro
caminos el mismo día (rama ya integrada, rama inexistente, sin argumentos, rama que toca migraciones) y
en los cuatro dejó el árbol principal intacto y ninguna carpeta residual. No se ejercitó todavía el
camino completo con merge real, instalación, suites y empuje: ese tramo es NO MEDIDO.

## Invalidation Criteria

Deja de valer si la integración pasa a hacerse por otro mecanismo (por ejemplo, pull requests fusionados
en GitHub) o si `scripts/integrar-rama.sh` se retira. La regla 2 no caduca.
