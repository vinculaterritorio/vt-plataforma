#!/usr/bin/env bash
# Despliega el API a Railway con identidad de commit — #173, #70.
#
# ───────────────────────────────────────────────────── POR QUÉ EXISTE
#
# `railway up` a secas sube el directorio y deja un despliegue que NO declara de
# qué commit salió: en el JSON del deployment sólo hay `id`, `status`,
# `createdAt` y un `imageDigest`. Ni rama, ni SHA, ni repositorio.
#
# El 17-09-2026 eso costó caro. Producción llevaba **veinte horas** corriendo un
# código que nadie podía nombrar, con ocho merges a `main` sin desplegar detrás
# —uno de ellos el arreglo de un defecto de datos—, y se descubrió sondeando el
# servicio desde fuera: una respuesta de `/api/v1/auth/callback` tenía la forma
# que `main` ya había corregido. Reconocer el código por su huella no es una
# manera de operar.
#
# Este guion pasa el commit como argumento de construcción. El proceso lo
# anuncia al arrancar (`main.ts`, línea del `[build]`) y `vigilar-produccion.mjs`
# lo lee de los logs para compararlo con `main`.
#
# ───────────────────────────────────────────────── LO QUE NO ARREGLA
#
# **Esto no es un carril automático.** Sigue habiendo que ejecutarlo a mano
# después de mezclar. Mientras el servicio de Railway no siga a `main` desde
# GitHub (#70), el desfase vuelve en cuanto alguien se olvide. Lo que cambia es
# que ahora el olvido **se ve**: el vigía lo dice.
#
# ──────────────────────────────────────────────────────────── USO
#
#   bash scripts/desplegar-api.sh            # despliega el HEAD actual
#   bash scripts/desplegar-api.sh --forzar   # aunque el árbol esté sucio
set -euo pipefail

SERVICIO="vinculaterritorio-api"
FORZAR="${1:-}"

cd "$(dirname "$0")/.."

# ── 1 · Qué se va a desplegar, exactamente ───────────────────────────────────
COMMIT="$(git rev-parse HEAD)"
CORTO="$(git rev-parse --short HEAD)"
RAMA="$(git rev-parse --abbrev-ref HEAD)"

echo "▸ commit  ${CORTO}  (${RAMA})"

# ── 2 · Un árbol sucio produce una imagen que miente ─────────────────────────
# El commit anunciado sería el de git y el código subido sería otro: lo que hay
# en disco. Es peor que no declarar nada, porque parece fiable.
if [ -n "$(git status --porcelain)" ]; then
  echo "✗ el árbol tiene cambios sin confirmar."
  echo "  La imagen llevaría escrito ${CORTO} y dentro iría otra cosa — una"
  echo "  identidad falsa es peor que ninguna. Confirma o descarta, o usa --forzar"
  echo "  sabiendo que el commit anunciado NO describirá lo desplegado."
  [ "$FORZAR" = "--forzar" ] || exit 1
  echo "  … --forzar: se continúa, y el commit anunciado no es de fiar."
fi

# ── 3 · Desplegar main y no otra cosa, salvo que se diga ─────────────────────
if [ "$RAMA" != "main" ] && [ "$FORZAR" != "--forzar" ]; then
  echo "✗ estás en '${RAMA}', no en main."
  echo "  Producción se despliega desde main. Usa --forzar si sabes lo que haces."
  exit 1
fi

# ── 4 · El punto de retorno, ANTES de tocar nada ─────────────────────────────
# Si el despliegue nuevo sale mal, esto es lo que hay que volver a poner.
echo "▸ punto de retorno (despliegue vigente):"
railway deployment list --service "$SERVICIO" --json 2>/dev/null \
  | head -c 400 | grep -oE '"id": "[^"]+"|"createdAt": "[^"]+"' | head -2 | sed 's/^/    /' \
  || echo "    (no se pudo leer; anótalo a mano antes de seguir)"

# ── 5 · Fijar la identidad, y luego subir ────────────────────────────────────
#
# `railway up` NO admite `--build-arg` (medido con el CLI 5.35: «unexpected
# argument '--build-arg' found»), así que el commit no puede entrar como
# argumento de construcción por esta vía. Entra como variable del servicio, que
# el proceso lee en `main.ts`.
#
# `--skip-deploys` para que fijar la variable no dispare un despliegue por su
# cuenta: el que vale es el de la línea siguiente, que además sube el código.
#
# LO QUE ESTO NO GARANTIZA, y hay que saberlo: la identidad vive en la
# configuración del servicio, no dentro de la imagen. Este guion las fija juntas,
# así que un despliegue hecho por aquí siempre dice la verdad. Pero **una vuelta
# atrás desde el panel de Railway dejaría la variable apuntando al commit nuevo
# mientras corre la imagen vieja** — y entonces el anuncio mentiría, que es peor
# que no tenerlo. Si se revierte desde el panel, hay que fijar la variable a mano
# al commit que corresponda. Queda anotado en #173.
echo "▸ fijando la identidad del artefacto…"
railway variables --service "$SERVICIO" --set "VT_COMMIT=${COMMIT}" --skip-deploys >/dev/null

echo "▸ desplegando ${CORTO} a ${SERVICIO}…"
railway up --service "$SERVICIO" --ci

echo
echo "▸ desplegado. Comprueba que llegó:"
echo "    node scripts/vigilar-produccion.mjs"
echo "  y que el proceso lo anuncia:"
echo "    railway logs --service ${SERVICIO} | grep '\\[build\\]'"
