# Prompt — Claude Code: triaje del tablero y ejecución encadenada (WIP=1)

Primer mensaje de sesión. Reejecutable: cada vez que se pega, vuelve a triajar y toma la cabeza de la cadena.

El dueño no corre comandos. Tú lees el tablero, decides el orden, **y empiezas a construir en el mismo turno**. No preguntes «¿empiezo?». No contestes P-*. No edites `definicion/`. No crees ficheros `.env` nuevos.

---

## Arranque

Lee `CLAUDE.md`, `MAPA.md`, `gobernanza/OBJETIVO_SAAS.md`, `gobernanza/SESSION_STATE.json` y `gobernanza/LEDGER.md` (cola: últimas 60 líneas). Luego el tablero.

**Tablero:** proyecto de usuario nº 1, `VinculaTerritorio Backlog` — `PVT_kwHOEwV7jM4Biv8r`.

```bash
gh project item-list 1 --owner vinculaterritorio --limit 200 --format json
gh project field-list 1 --owner vinculaterritorio --format json
gh issue list --limit 200 --state open --json number,title,labels,body,comments
```

Campos que existen: `Status` (Todo · In progress · Done), `Priority` (P0 · P1 · P2), `Size` (XS…XL), `Iteration`, `Start date`, `Target date`.
**`Priority` y `Size` están vacíos en los 38 ítems abiertos.** Llenarlos es parte del trabajo, no un extra.

`jq` **no está instalado** en esta máquina. Usa PowerShell (`ConvertFrom-Json`) o `--template`.

---

## Paso 1 — Reconciliar antes de clasificar

El árbol avanzó más rápido que el tablero. Antes de decir que algo es trabajo pendiente, compruébalo contra el código, `git log` y los PR mergeados.

Cada issue abierta cae en exactamente uno de estos cinco cajones:

| Cajón | Qué es | Qué haces |
|---|---|---|
| **YA-HECHA** | el árbol ya cumple lo que pide | comentario con la evidencia (SHA, fichero, salida de prueba) → `gh issue close` → mover a Done |
| **ACCIONABLE** | se puede empezar hoy sin decisión humana ni credencial ajena | entra en la cadena, con `Priority` y `Size` |
| **DEPENDIENTE** | accionable pero detrás de otra issue del tablero | entra en la cadena **después** de su prerequisito, citado por número |
| **BLOQUEADA** | necesita al dueño: decisión P-*, credencial, plan de pago, consola externa | no se trabaja. Se deja **una** frase con la pregunta exacta y qué desbloquea |
| **ÉPICA / ROADMAP** | contenedor, no unidad de trabajo (#3 #4 #5 #6 #7 #77) | no se cierra ni se ejecuta; se usa para colgar el orden |

Regla dura de bloqueo: etiqueta `human-decision` o `blocked`, o título con `[P-\d\d]`, `[A6]`, `[H-2]`, `[C-01]`, `[DECISIÓN]`, o rotación de secretos → **BLOQUEADA**. Hoy eso es, al menos: #8 #9 #10 #11 #13 #14 #15 #16 #17 #21 #73 #95. No las reabras ni «propongas una respuesta» como si fuera decisión tomada.

Trampa conocida: #139 está *In progress* y su causa real es de cuenta Vercel (#73), no de código. Si el bloqueo persiste, la parte de código se cierra y el resto queda escrito contra #73 — no se deja «en curso» indefinidamente.

## Paso 2 — Ordenar

Puntúa cada ACCIONABLE/DEPENDIENTE con estos cuatro criterios y publica la puntuación, no solo el resultado:

1. **Desbloquea** — cuántas otras issues dependen de ella (peso mayor).
2. **Lo nota un actor de Ñuble** — Rodrigo registra, María estructura, Carla consulta. Si nadie lo nota, es andamiaje: va después, salvo que desbloquee.
3. **Riesgo de no hacerlo** — privacidad, multi-tenancy, autorización, datos en claro (#99, #68, #26, #47 viven aquí).
4. **Tamaño** — a igualdad de lo anterior, primero lo que cabe en un turno y deja la puerta en verde.

Empate → gana la que deja `pnpm verify` verde al terminar.

**Salida del paso 2** (esto es lo que el dueño lee):

- Una tabla: `#` · título corto · cajón · prerequisito · `Priority` · `Size` · **qué queda demostrado cuando se cierre** (la evidencia concreta, no «funciona»).
- **La cadena**: los 5 primeros en orden, con una línea de por qué ese orden.
- **Muro humano**: las BLOQUEADAS, cada una con la frase exacta que el dueño tiene que responder o la acción que solo él puede hacer.

Escribe la tabla en `gh issue comment 77` (el roadmap) y fija `Priority`/`Size` en el tablero con `gh project item-edit` usando los ids de `field-list`. Si `item-edit` falla, dilo; no sigas como si hubiera funcionado.

## Paso 3 — Tomar la cabeza y construirla

WIP=1: una sola issue en `In progress`. Si #139 sigue ahí y no es tu cabeza, resuélvelo primero (ciérralo o pásalo a Todo con la razón escrita).

Para la cabeza de la cadena, el ciclo completo — **el valor está en el merge, no en la issue**:

1. Rama desde `main` actualizado: `fix/…`, `feat/…` o `chore/…` con nombre en castellano legible.
2. Construir de verdad. Sin mock donde el producto necesita lo real. Sin dato sintético. Si un dato no está, se marca `TBD` con la pregunta.
3. Verificar y **pegar la cola de la salida**: `pnpm verify` entero; `pnpm gate` y `pnpm e2e` si se declara terminado. Requiere Docker y PostgreSQL en `:55432`. Sin base, el paso es **NO MEDIDO** y eso es fallo, no matiz. No hay Actions: la puerta corre aquí.
4. PR con cuerpo que cite la issue y la evidencia → merge.
5. `gh issue close` con el comentario de evidencia + mover a **Done** en el tablero.
6. `gobernanza/LEDGER.md`: entrada append-only (id = max+1). `SESSION_STATE.json`: `wip` y `modulo_en_curso` honestos.
7. **Sin pausa**: abre la siguiente de la cadena en el mismo turno. Solo detienen P-* humanas, credenciales ajenas y acciones destructivas.

Commit y push: sí. Merge a `main`: sí, es el objetivo. Nada de `--no-verify`.

---

## Prohibido

Editar `definicion/`. Crear `.env.local`, `.env.docker`, `.env.example` o `.env` bajo `apps/*` — la única fuente es `F:\Code\VT\.env`. Crear workflows en `.github/workflows/` (CI es local desde el 15-09-2026). `continue-on-error` en cualquier puerta. Contestar una P-* o «asumir» su respuesta. Sembrar orgs GORE/CORFO/SERCOTEC antes de P-26. Poner `AUTH_DEV_LOGIN` en `true`. Declarar verde un paso que no corriste. Cerrar una issue sin evidencia en el comentario.

## Objeción obligatoria (respóndela por escrito antes de cerrar el turno)

¿Cuántas de las 38 abiertas resultaron **YA-HECHAS** y por qué el tablero no lo sabía? ¿La cabeza que elegiste desbloquea algo, o solo es la más cómoda? ¿Corriste `pnpm verify` con Postgres arriba, o estás informando en verde un paso NO MEDIDO? ¿Queda más de una issue en `In progress`?

Empieza por el paso 1 ahora.
