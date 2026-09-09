# Un secreto de producción vivió tres días en el repositorio

**09-09-2026.** El `AUTH0_CLIENT_SECRET` de Google —el de producción, no un
marcador— estuvo escrito en claro dentro de dos guías de despliegue
versionadas, y viajó a `origin/main` el **06-09-2026**. Se detectó el
**09-09-2026**.

Este archivo existe porque el arreglo del código es la parte fácil y la que no
sirve de nada por sí sola.

## Lo único que repara esto: rotar la credencial

**Pendiente. Solo lo puede hacer el dueño.** En Google Cloud Console →
*APIs & Services* → *Credentials* → el cliente OAuth de VinculaTerritorio →
*Reset secret*. Después hay que ponerlo en el proveedor de despliegue (Railway)
y en `apps/api/.env` local, que **no** está versionado y por eso conserva el
valor sin riesgo de publicarlo.

Mientras no se rote, el secreto sigue siendo válido y sigue siendo público:

- está en el **historial de git**, así que `git log -p` lo devuelve aunque los
  archivos de hoy ya no lo tengan;
- está en **`origin/main`**, es decir fuera de esta máquina;
- y cualquiera que clonara el repositorio entre el 06 y el 09 lo tiene en
  disco, se enterara o no.

Reescribir el historial no lo arregla: no alcanza a las copias ya distribuidas,
y una credencial que se publicó hay que darla por comprometida sin más.

## Qué se hizo el 09-09

1. **Se sacó el valor de los dos archivos versionados** que lo tenían,
   `docs/historico/DEPLOYMENT_PROCEDURE.md` y
   `docs/historico/DEPLOYMENT_PRODUCTION.md`. Esto NO deshace la exposición;
   solo evita seguir repartiéndolo en cada copia nueva.
2. **Se comprobó el resto del repositorio.** Otros cuatro documentos mencionan
   la variable pero con marcadores (`<GOCSPX-tu-secreto>`, `TU_SECRETO`), que
   son correctos y se quedan. `apps/api/.env` sí tiene el valor real y está en
   `.gitignore`: verificado con `git ls-files`, no está en git.
3. **Se puso una puerta**, `scripts/check-secretos.mjs`, dentro de la
   verificación autoritativa. Falla si un archivo versionado contiene algo con
   forma inequívoca de credencial. No imprime nunca el valor —solo archivo,
   línea, familia y largo—, porque un informe que copia el secreto lo reenvía a
   los registros de CI, que es otro sitio del que habría que sacarlo.

## Por qué la puerta mira tan poco

Solo detecta prefijos que identifican una credencial por sí solos: `GOCSPX-`,
`AIza`, `sk-`, `ghp_`, `AKIA`, cabeceras de clave privada. **No** intenta
adivinar «una contraseña».

El modo de fallo real de un detector de secretos no es el falso negativo: es el
falso positivo. Una puerta que se pone roja en cada corrida por los marcadores
de la documentación se apaga en una semana, y una puerta apagada no protege de
nada. Por eso las pruebas fijan los **dos** lados, y el lado «los marcadores
pasan» tiene tantos casos como el otro.

## Lo que sigue abierto

- [ ] **Rotar el secreto en Google Cloud.** Es del dueño y no está hecho.
- [ ] Revisar los registros de acceso del cliente OAuth entre el 06 y el 09 por
      si hubo uso que no reconozcas.
