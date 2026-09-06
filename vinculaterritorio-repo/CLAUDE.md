# Código — leer primero la raíz

Este directorio es el **monorepo de runtime** (L-004). Rector, specs y concilio viven **un nivel arriba**, es decir en el directorio que contiene a éste:

`../CLAUDE.md` · `../spec.md` · `../MAPA.md` · `../gobernanza/PROMPT_CONCILIO.md`

(Aquí ponía `F:\Code\VT\…`. **Esa unidad no existe en la máquina**, así que la
ruta mandaba a buscar a un sitio que no está y había que adivinar dónde vivía de
verdad cada documento. Una ruta absoluta a un disco concreto caduca en cuanto el
repositorio cambia de sitio; una relativa no.)

**Antes de tocar nada, el estado vigente** —qué está medido, qué falta y de quién
es— está en `../gobernanza/ESTADO_MEDIDO_2026-09-05.md`, cuya primera página lo
resume. Y la puerta de verificación es `scripts/verificacion-autoritativa.sh`, no
`pnpm verify`: la segunda no corre el lint, ni el build del front, ni las diez
suites SQL, ni comprueba que las migraciones apliquen sobre una base vacía.

ADR aquí: `docs/adr/`. Tokens: `packages/ui/src/styles/tokens.css`.
Referencia GUI: `../specs/001-vs01-ui/design/30-shell.html`.
Demo arnés: `apps/api/src/demo` — no es producción.
