---
name: integrar-rama
description: Integra a origin/main la rama de otro agente (codex/344, agy/345…) o cualquier rama, en un árbol de trabajo aparte y con mediciones, sin tocar el árbol principal ni empujar lo que el main local tenga a medias. Usar siempre que haya que hacer merge de una rama, integrar el trabajo de Agy o Codex, o empujar a main mientras el main local lleva commits sin empujar. Nunca encadenar a mano «git worktree add … ; cd … ; git merge …».
---

# integrar-rama

Un solo camino: `scripts/integrar-rama.sh`. No se arma la secuencia a mano (LEARN-063).

## Pasos

1. **Mira antes de integrar.** `git log --oneline origin/main..<rama>` y `git diff --stat origin/main...<rama>`. Si la rama toca `db/migrations/` o `definicion/`, este camino no vale: se mide con `bash scripts/medir-rama.sh <rama> [--spec <ruta>]` (árbol y base desechables, suite del API contra la base de la rama; #383), y la migración lleva además su ensayo sobre copia fiel y su orden de despliegue (runbook).
2. **Mide sin empujar.**
   ```bash
   bash scripts/integrar-rama.sh <rama> "merge: #<n> … (<agente>)"
   ```
   Crea un árbol aparte con nombre único desde `origin/main`, comprueba que está dentro de él, fusiona, instala y corre tipos y suites de lo que la rama toca. Sale distinto de cero y no deja nada si algo falla.
3. **Lee el resultado.** Un rojo no se empuja. Si un rojo pasa a solas, se comprueba a mano tres veces y se dice en la evidencia que es intermitente; no se calla.
4. **Empuja.** La misma orden con `--empujar`. Empujar `main` despliega la web: sólo con la autorización del dueño vigente.
5. **Trae el merge al árbol principal.** `git fetch && git merge --no-ff origin/main`. Si el `main` local lleva trabajo sin empujar pueden salir conflictos: se resuelven conservando los dos cambios, se corre la suite afectada y se confirma. Nunca `reset` ni `checkout` sobre trabajo sin empujar.
6. **Deja constancia.** Marca los puntos en la issue, publica `## Evidencia` con lo medido y lo NO MEDIDO (el guion no corre las pruebas del API, `verify`, `gate` ni `e2e`), y actualiza `.claude/orquestacion.json`.

## Reglas que este skill existe para imponer

- **Una orden que escribe en git no va detrás de un `;`** en una línea que depende de un `cd` anterior. Con `;` corre aunque el `cd` haya fallado, y corre donde estés.
- **Antes de `merge`, `push`, `reset`, `checkout` o `install` en un árbol aparte, comprobar dónde se está:** `git rev-parse --show-toplevel`. El guion lo hace solo; a mano, también.
- **Un árbol aparte no reutiliza nombre.** En Windows `git worktree remove` puede dejar la carpeta (ficheros de `node_modules` en uso) y el siguiente `git worktree add` falla.
- **Si la salida de una orden no cuadra** —un `diff --stat` con ficheros que la rama no toca, marcas de conflicto donde no debía haber—, se para y se mira dónde corrió, antes de la orden siguiente.
