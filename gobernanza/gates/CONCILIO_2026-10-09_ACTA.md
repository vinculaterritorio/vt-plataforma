# Acta del concilio — 09-10-2026 · capacidades, producción, #67/#307 y orden de trabajo

**Gate: APPROVE_WITH_FINDINGS.** Lo construido el 09-10 para #330 y #344 punto 2
**no se ratifica tal cual**: el consejo confirma el principio de cada decisión
y exige cambios antes de desplegar el API.

Método (orden del dueño, 09-10; modelo `karpathy/llm-council`): tres etapas.
Pregunta: `CONCILIO_2026-10-09_PREGUNTA.md`. Respuestas anónimas y hechos
medidos entre etapas: `CONCILIO_2026-10-09_ETAPA2.md`. Quien preside
(orquestador) no opinó en ninguna etapa; esta acta compila.

## Quiénes y cómo

| Etapa | Qué | Quién |
|---|---|---|
| 1 | Opinión independiente, sólo lectura, sin verse | `backend`, `frontend`, `ui-ux`, `bi`, `qa` como CONTRA |
| 2 | Revisión cruzada de las cinco respuestas, barajadas y sin autor; voto final; orden | los mismos cinco |
| 3 | Síntesis | orquestador, presidiendo |

Entre etapas se midió, sobre la copia del respaldo de producción del 08-10: la
universidad tiene 4 gestores institucionales activos; sus 4 capacidades tienen
un mismo autor; las 2 capacidades de la empresa están `validada` y selladas por
su propia autora.

**Nada de lo que sigue se ejecutó**: son lecturas de código en las que
coinciden varios miembros. Las pruebas que lo acrediten son la primera tarea.

## Orden agregado de las respuestas (etapa 2)

Correspondencia, revelada ahora: A = `ui-ux` · B = CONTRA (`qa`) · C = `bi` ·
D = `backend` · E = `frontend`.

| Respuesta | Posiciones que recibió (5 revisores) | Media |
|---|---|---|
| B · CONTRA | 1, 1, 1, 1, 1 | 1,0 |
| D · backend | 2, 2, 2, 2, 2 | 2,0 |
| C · bi | 4, 3, 4, 3, 3 | 3,4 |
| A · ui-ux | 3, 4, 3, 4, 4 | 3,6 |
| E · frontend | 5, 5, 5, 5, 5 | 5,0 |

Ningún revisor encontró una afirmación que el código desmienta. Dos erratas:
la ruta del puntaje es `apps/api/src/modules/matching/match.service.ts`, y el
ejemplo de «corregir la disponibilidad» no ocurre desde la página, que no
envía ese campo.

## Decisiones del consejo (voto final, etapa 2)

| # | Pregunta | Etapa 1 | Voto final | Decisión |
|---|---|---|---|---|
| P1 | Editar una capacidad validada o rechazada | C×3, D×2 | **D, 5 de 5** | Vuelve a «declarada» **sólo si algún valor difiere de verdad**. También desde `en_revision` (3 de 5). El evento lleva en `detail` un código de «sello anulado». Al volver al listado, la pantalla lo dice |
| P2 | Capacidad sin autor | B×5 | **B, 5 de 5** | No se valida desde la aplicación. **El mensaje deja de prometer una vía que no existe**: hoy ninguna ruta de plataforma valida |
| P3a | La autora pide revisión | sí×5 | **sí, con condiciones, 5 de 5** | (1) quien editó por última vez tampoco valida; (2) la autora no deshace un dictamen ajeno: ni quita un sello que puso otra persona ni revierte su rechazo; (3) la acción tiene control en pantalla. Dos miembros (`bi`, CONTRA) añaden que pedir revisión no debería subir el puntaje: **no se decide aquí**, los pesos del puntaje son P-03 |
| P3b | Universidad con un solo gestor | A×3, B×2 | **B, 5 de 5** | Queda sin validar hasta que la plataforma dé un segundo gestor (L-196). El error dice ese paso. Abrir una ruta de plataforma exigiría una política RLS nueva: es del dueño. Producción tiene 4 gestores: hoy no afecta a nadie |
| P4 | Dónde se edita | C×5 | **C, 5 de 5** | Página propia. Observado sin bloquear: `style` en línea, un glifo como icono, «ecosistema» donde I-6 dice región, insignias de «rechazada» y «en revisión» con el tono de «declarada» |
| P5 | Desfase de producción (recomendación al dueño) | C×5 | **C, 5 de 5; B mientras tanto** | Recorrer en navegador en local antes de desplegar. **No desplegar el API con los huecos de P3a** (`backend`, `frontend`, CONTRA). Mientras no se despliegue, la web no ofrece «Editar». El despliegue además activa la restricción de rol y tipo de `policy.guard.ts`, no sólo la ruta nueva |
| P6 | Cierre de #67 y de la épica #307 | B×2, D×2, A×1 | **D, 5 de 5** | #67 queda cerrada, con su alcance rotulado. **#307 se reabre** con una hija nueva por la corrida en producción y por roles, bloqueada por la cuenta de prueba |
| P7 | Ramas del 02-10 y stash de `main` | — | **A, 5 de 5** | Clasificar su contenido contra `main` en sólo lectura antes de tocar nada; el stash, primero |
| P8 | Orden de trabajo | — | **A, 5 de 5** | Huecos de capacidades → #343 → #337. No en paralelo (WIP=1) |
| P9 | `vt_dev` | — | **C, 5 de 5** | Que las pruebas no dependan del tamaño de la base, y además reconstruirla. El corte a 100 merece su propia prueba |

P7, P8 y P9 se plantearon en la etapa 2: tienen voto de los cinco, pero no
pasaron revisión cruzada.

## Objeción de CONTRA (textual)

> El consejo va a ratificar I-13 a I-15 como un control de dos personas que el
> código no impone. Cualquiera de las otras tres gestoras de producción puede
> reescribir entera una capacidad ajena y validar su propio texto, porque sólo
> se compara `created_by`. La autora puede quitar con un clic el sello que otra
> persona puso, porque el botón «Quitar validación» no se bloquea. Las dos
> capacidades de la empresa siguen `validada` selladas por su propia autora y,
> congeladas por I-9, nadie puede corregirlas desde la aplicación mientras
> puntúan 1.0. Ratificar el nombre «segregación de funciones» antes de ejecutar
> las tres pruebas que hoy son sólo lectura es dar verde sin medir; el API no
> debería desplegarse con ese rótulo hasta que una prueba que hoy falle deje de
> fallar.

Cómo se atiende: el consejo no ratifica el rótulo. La primera tarea son las
tres pruebas, escritas para fallar hoy. La cuarta frase (las 2 capacidades
autoselladas de la empresa) **queda sin resolver**: va al dueño como hallazgo
con la recomendación de `bi` de que al menos sean distinguibles de las selladas
por un tercero.

## Especialistas, en una línea cada uno

- **backend:** falta `updated_by`; `validarCapacidad` lee sin `FOR UPDATE`; una ruta de plataforma choca con la RLS de `capability`.
- **bi:** el sello es el numerador de «capacidad validada»; una invalidación sin `detail` no deja histórico; «capacidad validada» no tiene M-xx ni firma de Product (P-03): ninguna cifra derivada se pinta.
- **frontend:** la página envía siempre los cinco campos; I-15 no tiene pantalla; los mensajes dicen qué pasó y no qué hacer.
- **ui-ux:** el aviso del reinicio es texto secundario; tras guardar se vuelve al listado sin decir que el estado cambió.

## Lo que se hace a partir de esta acta

1. **Pruebas que hoy fallan** (antes de tocar el servicio): otra gestora edita
   la capacidad de A y la valida; la autora manda `declarada` sobre su
   `rechazada`; la autora quita un sello ajeno; un PATCH idéntico sobre una
   `validada`.
2. **API:** comparar valores; reiniciar también desde `en_revision`; `detail`
   con el código de sello anulado; registrar quién editó por última vez
   (columna nueva: migración **0091**, a reservar) y segregar contra ella;
   bloqueo de fila al validar; mensajes de P2 y P3b.
3. **Web:** control de «pedir revisión»; aviso al volver al listado; insignias
   distinguibles; «región» en vez de «ecosistema»; el botón «Quitar validación»
   respeta lo que diga el servidor.
4. **Mientras tanto:** la web no ofrece «Editar» contra un API que no tiene la
   ruta.
5. Recorrido en navegador en local, y sólo entonces la recomendación al dueño
   de desplegar el API.
6. Después: #343, y después #337.

Interinas afectadas: I-13 (modificada), I-14 (confirmada, con el mensaje
corregido), I-15 (confirmada con tres condiciones), I-16 (confirmada). Quedan
como interinas **del concilio**, a ratificar por el dueño.
