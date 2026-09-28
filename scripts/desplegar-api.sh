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
# anuncia al arrancar (`main.ts`, línea del `[build]`) y lo publica en `/health`
# (campo `commit`, desde #237); `vigilar-produccion.mjs` lo lee de `/health`, con
# los logs de respaldo, para compararlo con `main`.
#
# ───────────────────────────────────────────────── LO QUE NO ARREGLA
#
# **Esto no es un carril automático.** Sigue habiendo que ejecutarlo a mano
# después de mezclar. Mientras el servicio de Railway no siga a `main` desde
# GitHub (#70), el desfase vuelve en cuanto alguien se olvide. Lo que cambia es
# que ahora el olvido **se ve**: el vigía lo dice.
#
# Lo que sí dejó de depender de que alguien se acuerde (21-09-2026) es la
# COMPROBACIÓN de que el despliegue llegó: antes eran dos órdenes impresas para
# copiar a mano, y ahora las corre este guion y falla si no converge. Ver el
# bloque 6.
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
#
# Desde #237 el `Dockerfile` además HORNEA el commit en la imagen
# (`apps/api/.vt-commit`) a partir del `ARG VT_COMMIT`, y la app lo prefiere a
# la variable. Si Railway entrega esta variable del servicio como argumento de
# construcción —su documentación dice que sí; NO MEDIDO—, una vuelta atrás a una
# imagen construida después de #237 dice su commit de verdad. Si no la entrega,
# el fichero sale `desconocido` y todo queda como se describe arriba.
#
# LO QUE EL HORNEADO NO CUBRE, y es peor que antes en un caso: un «Redeploy»
# del panel que RECONSTRUYE un despliegue viejo construye ese código con la
# `VT_COMMIT` que tiene el servicio ahora —la de este guion, el commit nuevo—.
# El fichero horneado miente y, como manda sobre la variable, fijar la variable
# a mano DESPUÉS no lo arregla: hay que fijarla ANTES de reconstruir, o
# reconstruir otra vez tras fijarla. Un Rollback que REUTILIZA la imagen, en
# cambio, dice la verdad. Resumen en CLAUDE.md («Limitación escrita»).
echo "▸ fijando la identidad del artefacto…"
railway variables --service "$SERVICIO" --set "VT_COMMIT=${COMMIT}" --skip-deploys >/dev/null

echo "▸ desplegando ${CORTO} a ${SERVICIO}…"
railway up --service "$SERVICIO" --ci

# ── 6 · La comprobación, que ya no es un recado ──────────────────────────────
#
# Aquí abajo decía «▸ desplegado. Comprueba que llegó:» y dejaba dos órdenes
# para que las copiara una persona. Un paso manual después de desplegar es un
# paso que se salta, y saltárselo es exactamente lo que dejó a producción
# veinte horas sirviendo código viejo el 17-09-2026.
#
# `VT-TST-CORE-001` (P0) pide «ejecutar smoke suite tras deployments
# relevantes». La suite existía y corría en la puerta; lo que faltaba era el
# deployment. Ya lo hay: el despliegue no termina hasta que producción sirve lo
# que se subió.
#
# ──────────────────────── POR QUÉ SE ESPERA, Y NO SE COMPRUEBA Y YA
#
# `railway up` vuelve cuando la imagen está SUBIDA, no cuando el contenedor
# nuevo atiende. Comprobar en ese instante mide el contenedor VIEJO: una
# verificación que pasa siempre y no mira nada, que es peor que no tenerla.
#
# ───────────────────────────────────── LO QUE ESTO NO PUEDE VER
#
# El vigía distingue «el API corre otro commit» leyendo `/health` (#237) y, de
# respaldo, los logs de Railway. Con un API anterior a #237 y sin `railway`
# autenticado eso degrada a NO MEDIDO y sólo queda el sondeo de rutas,
# que caza un API viejo únicamente si el código nuevo AÑADE rutas: un cambio que
# sólo toque el cuerpo de una respuesta pasaría inadvertido. Se dice aquí para
# que nadie lea este verde como más de lo que es.
# Configurables para poder PROBAR este bloque por los dos lados sin desplegar
# nada: con una espera de diez segundos se comprueba en el acto que el camino
# del fallo falla. Un bucle de reintentos que nadie ha visto agotarse es un
# bucle del que sólo se conoce la mitad.
ESPERA_MAXIMA="${VT_ESPERA_DESPLIEGUE:-300}"   # cinco minutos; un arranque normal tarda menos de uno
INTERVALO="${VT_INTERVALO_DESPLIEGUE:-10}"
SALIDA="$(mktemp)"
trap 'rm -f "$SALIDA"' EXIT

echo
echo "▸ esperando a que producción sirva ${CORTO} (hasta ${ESPERA_MAXIMA}s)…"
transcurrido=0
while [ "$transcurrido" -lt "$ESPERA_MAXIMA" ]; do
  if node scripts/vigilar-produccion.mjs >"$SALIDA" 2>&1; then
    echo
    cat "$SALIDA"
    echo
    echo "════ Desplegado Y VERIFICADO: producción sirve ${CORTO} ════"
    exit 0
  fi
  sleep "$INTERVALO"
  transcurrido=$((transcurrido + INTERVALO))
  echo "  … ${transcurrido}s"
done

echo
cat "$SALIDA"
echo
echo "✗ la imagen se subió, pero producción no la sirve tras ${ESPERA_MAXIMA}s."
echo "  Esto NO significa necesariamente que el despliegue fallara: puede seguir"
echo "  arrancando. Lo que sí significa es que NADIE puede afirmar todavía que"
echo "  producción corra ${CORTO}. Mira arriba qué comprobación quedó roja, y el"
echo "  punto de retorno que se imprimió al empezar."
exit 1

