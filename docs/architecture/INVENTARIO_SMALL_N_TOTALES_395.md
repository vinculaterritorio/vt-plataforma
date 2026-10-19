# Inventario de totales junto a celdas suprimidas — #395

**Qué es:** el inventario que pide el criterio 1 de #395: cada sitio que suprime con
`suprimirConComplemento` / `agruparBajoUmbral` (`apps/api/src/common/small-n.ts`) y cada
vía por la que se conoce o se publica el TOTAL de las celdas escondidas. Sobre cada
sitio se aplica el criterio 2: si el total se publica o es deducible, las celdas
escondidas quedan acotadas y hay que resolverlo (no publicando el total si hay celdas
escondidas —la regla corregida de la 0116—, o con el intervalo de la regla corregida).
**Base:** árbol `kimi/395-small-n-totales` (worktree issue-395), leído archivo por
archivo el 19-10-2026. No se ejecutó nada para escribir las secciones 1–4: las
afirmaciones de código llevan fichero:línea. Lo que sólo se comprueba ejecutando va en
«No medido» (§6).
**Rol:** BI del concilio, sin firma. Este documento no decide nada: los cierres que
contradicen una decisión del dueño quedan nombrados como ítems para el dueño (§5).
**Rescate/modelo:** la 0116 ya corrigió su caso (migración
`0116_el_gobierno_regional_cuenta_los_procesos_de_su_region.sql:255`: el total de
invitaciones sólo sale si `n_escondidas = 0`); medido en
`gobierno-regional-cuenta-sus-procesos-http.test.ts` (N1, N2). Aquí va el resto.

---

## 0. La regla y su agujero, en una página

`suprimirConComplemento` garantiza UNA de tres cosas sobre lo escondido: está vacío;
o reúne **dos o más celdas que suman al menos k**; o no quedó publicada ninguna celda
con qué comparar (`small-n.ts:76-92`). `agruparBajoUmbral` garantiza lo mismo para su
grupo «resto» (`small-n.ts:113-130`). Ninguna de las dos **publica un total**: su salida
no contiene la suma de lo escondido.

El hallazgo de #395: esa garantía se desploma si quien lee conoce la suma S de lo
escondido por otra vía. Cada celda escondida vale menos de k (la regla sólo esconde
celdas bajo k; el complemento plegado es una publicada, y en ambos algoritmos el plegado
ocurre como mucho UNA vez, porque añade una celda ≥ k y la suma deja de estar bajo k).
Con n celdas escondidas, cada una queda entonces acotada entre
`max(1, S − (n−1)·(k−1))` y `k − 1`. Con `S = n·(k−1)` la cota colapsa a un punto:
las n celdas salen exactas. Medido en la 0116 con k = 5: real `4/4/4/4` → publicado
`-/-/-/-/16` → las cuatro celdas exactas.

Consecuencia de diseño: **la garantía de estas funciones sólo vale si ninguna cifra que
la respuesta (o el producto) publique sea la suma de las celdas escondidas**. Donde un
artefacto publica ese total, la regla corregida es la de la 0116: el total sólo sale si
no hay ninguna celda escondida. Este inventario recorre los tres sitios de las dos
funciones (§1–§3) y los que ya tienen decisión o no usan estas funciones (§4).

**Los llamadores de las dos funciones** (grep exhaustivo, `apps/api/src`):

| Función | Llamador | Qué suprime |
|---|---|---|
| `suprimirConComplemento` | `modules/network/network.service.ts:140` (`byRegion`) | organizaciones por región, de TODA la plataforma (`organization` no lleva RLS, ADR-045) |
| `suprimirConComplemento` | `modules/network/umbral-territorial.ts:126` (filtro del directorio) | organizaciones por comuna dentro de una región |
| `agruparBajoUmbral` | `modules/analytics/snapshot.service.ts:476` (`porTerritorio`) | necesidades del mes por territorio, de la organización activa |
| `celdaPublicable` (sin complemento) | `modules/admin/admin.service.ts:251-252` (S-09) | celdas por organización, `platform.admin` — fuera del alcance de #395 por decisión del dueño (#282, ver §4) |

---

## 1. S-07 · `byRegion` de `/network` — el artefacto NO publica un total

| Pregunta de #395 | Respuesta (evidencia) |
|---|---|
| ¿Publica un gran total? | **No.** El contrato `Red` (`network.service.ts:47-68`) trae `nodes`, `edges`, `byRegion`, `umbralSmallN`, `totalVinculos`, `truncado`, `realzaCobertura`. Ninguno es la suma de las celdas de `byRegion`. |
| ¿Se deduce por `nodes` de la misma respuesta? | **No.** `nodes` son las organizaciones que aparecen en las aristas DEVUELTAS de la red del contexto (`network.service.ts:283-289`, acotadas por RLS y por el tope de vínculos); `byRegion` cuenta TODAS las organizaciones del directorio, vinculadas o no (`network.service.ts:139-164`; el test `network-http.test.ts:212-233` fija que «byRegion cuenta el ECOSISTEMA»). Son poblaciones distintas y ninguna contiene a la otra. |
| ¿`totalVinculos` sirve de total? | No: cuenta aristas (convenios/proyectos) del tenant, no organizaciones por región. |
| ¿Otra ruta publica el total de estas celdas? | **Sí, por decisión del dueño:** `GET /organizations` sin filtro entrega el directorio entero (plataforma, `organization` sin RLS) con su `X-Total-Count` exacto y la región de cada fila (`organizations.controller.ts`, inventario #332 S-17), y `GET /organizations/:id` entrega región y comuna. Quien enumere el directorio reconstruye cualquier celda de `byRegion` exacta. |

**Veredicto: sin cambio semántico**, y no por omisión:

- El artefacto no publica el total: la regla de la 0116 no tiene dónde enganchar aquí.
  La supresión complementaria de `byRegion` es hoy la única fricción que queda frente a
  quien lee sólo el mapa, y el propio test lo dice escrito:
  «el total del país se conoce por otra vía, así que si sólo UNA región queda escondida,
  restar las publicadas la revela» (`network-http.test.ts:302-308`).
- El cierre completo (que el total deje de ser conocible) es la **opción C de #281** —
  sacar la ubicación del directorio —, que el dueño decidió NO construir al elegir la A;
  consta en la cabecera de `umbral-territorial.ts:37-43` y en el inventario #332 (S-17,
  «Baja»). Con el total conocible por decisión del dueño, ocultar celdas concretas no
  protege al lector que haga la resta; proteger de verdad exigiría no publicar ninguna
  celda (u ocultarlas todas), lo que contradice #265.
- Residual que queda escrito: con el total del directorio conocido, las celdas escondidas
  quedan acotadas por la fórmula de §0 y exactas cuando `S = n·(k−1)`. Es el ítem D-1
  para el dueño (§5): confirmar explícitamente que la elección A + C-no-construida
  acepta ese residual en `byRegion`.

## 2. Filtro territorial del directorio (`umbral-territorial.ts`) — el total ancla lo publica `byRegion`, también por decisión del dueño

| Pregunta de #395 | Respuesta (evidencia) |
|---|---|
| ¿Qué se suprime? | El recorte `GET /organizations?region=XX` y `?comuna=XXXXX` no entrega filas ni `X-Total-Count` cuando su celda no es publicable (`organizations.controller.ts:202-213`). A grano de comuna, la celda se decide con `suprimirConComplemento` sobre las comunas de la región (`umbral-territorial.ts:113-126`). |
| ¿El artefacto publica un total? | No: la respuesta es la lista del recorte o nada; el total que viaja (`X-Total-Count`) es la propia celda preguntada, no una suma de celdas escondidas. |
| ¿El total de estas celdas se conoce por otra vía del producto? | **Sí:** la región sólo sirve comunas si `regionPublicadaEnLaRed` —la celda de la región está publicada en `byRegion` (`umbral-territorial.ts:101`)—, así que **cada vez que el oráculo de comunas puede decir «callada», el total de la región S está publicado en `/network`**. Además, `GET /organizations/:id` da la comuna de cada organización (misma decisión del dueño de §1). |
| ¿La resta simple está cerrada? | Sí, por diseño: con UNA comuna escondida, `S − Σ publicadas` la revela exacta, y por eso existe el complemento —medido en `directorio-small-n-http.test.ts:204-236` (Chillán Viejo no se deduce restando: lo escondido reúne ≥2 comunas que suman ≥ k). |
| ¿El agujero de cotas queda abierto? | Parcialmente, y de dos maneras distintas que conviene no mezclar (ver texto). |

**El agujero, con precisión.** Lo que el diseño acepta publicar —y acepta explícitamente,
ver el comentario de `small-n.test.ts:34-39`: «la resta sólo da la SUMA, y esa suma
alcanza k»— es la suma escondida `H = S − Σ servidas`. Sobre eso, dos lecturas:

- **Sin enumerar el directorio**, quien lee no sabe CUÁNTAS de las comunas vacías tienen
  organizaciones (cero y «callada» se contestan iguales, decisión #281 medida en
  `directorio-small-n-http.test.ts:167-175`), así que no conoce n y **ninguna celda queda
  individualmente acotada**: con S = 16 y las 21 comunas de Ñuble vacías, caben los
  mundos `[4,4,4,4]`, `[1,1,1,13]` (éste con plegado), `[4,4,4,3,1]`, etc. La cota por
  celda exige saber qué comunas son celdas, y eso sólo lo da el directorio.
- **Enumerando el directorio** (`/organizations` y `/:id`, decisión del dueño), cada
  comuna-celda se identifica y entonces la fórmula de §0 aplica celda a celda; con
  `S = n·(k−1)` salen exactas. Pero ese lector ya puede contar cada comuna exacta sin
  necesidad de cotas: la supresión entera queda deshecha por la vía que el dueño dejó
  abierta.

**Veredicto: sin cambio semántico.** Las dos vías por las que el total se conoce son
decisiones del dueño (#265 publica la celda de región; #281-A deja el directorio
abierto). Cerrar la lectura enumeradora exigiría dejar de publicar el total de una
región mientras alguna de sus comunas esté bajo k —una supresión a grano de comuna
disparada sobre el mapa de regiones, que apagaría la mayoría de los totales regionales
en la etapa temprana del producto y contradice la granularidad que #265 fijó—, y aun
así quedaría abierto el directorio. Es el ítem D-2 para el dueño (§5).

## 3. S-01 · Snapshot: `porTerritorio` junto a M-03 — SÍ hay total en el mismo artefacto; propio contexto y diseño ratificado

Éste es el sitio que responde «sí» a la pregunta de #395 «¿algún indicador o tablero
publica un total junto a celdas suprimidas con esta función?».

| Pregunta | Respuesta (evidencia) |
|---|---|
| ¿Qué se suprime? | `porTerritorio` agrupa con `agruparBajoUmbral` las necesidades del mes por territorio; el grupo «Otros territorios (agrupados)» sale con `total: null` cuando ni agrupado alcanza k (`snapshot.service.ts:458-490`). |
| ¿Un total se publica junto a esas celdas? | **Sí, en la misma respuesta:** M-03 publica `numerador: m03` (`snapshot.service.ts:500-512`) y `m03` es el recuento de necesidades creadas en el mes (`snapshot.service.ts:170-178`), que es EXACTAMENTE la suma de las celdas de `porTerritorio` (la misma tabla, la misma ventana, sin perder filas: «Sin territorio» agrupa los NULL). También el denominador de M-05 (`creadas`, `snapshot.service.ts:188-199`) es esa misma suma. |
| ¿Qué revela? | Con visibles y resto publicados, la resta `m03 − Σ publicadas` da la suma escondida; con UNA celda escondida (resto de 1 celda) la revela exacta; con `S = n·(k−1)` todas exactas. El caso medido de la 0116 (`4/4/4/4 → -/-/-/-/16`) ocurre aquí entero si una organización crea 4 necesidades en cada una de 4 comunas en el mes. Además el propio `resto` publica `celdas` (n) y `total` (S), las dos piezas de la fórmula de §0. |

**Por qué no se cambia.** Dos razones, cada una suficiente:

1. **Propio contexto, mitigado por otra ruta de la misma audiencia.** El snapshot es de
   la organización activa (`withTenantContext` sin alcance, `snapshot.service.ts:155`;
   el inventario #332 S-01 lo acredita), y su audiencia (`need.view`, igual que
   `indicators.controller.ts:15`) ya puede listar las necesidades propias con su
   `communeCut` (`needs.controller.ts:150-159`) y recontar cada celda exacta. La supresión
   de `porTerritorio` es formato P-16, no protección contra quien lee. La cabecera del
   servicio lo dice: «todo es del contexto activo, así que el umbral small-N no suprime
   ningún indicador aquí» (`snapshot.service.ts:4-7`).
2. **Diseño ratizado por el dueño.** Que las M-xx se publican bajo k con `bajoUmbral`
   como aviso pasó por el concilio (L-077; renombrado en #315; inventario #332 S-01 y
   §5.4: «Baja hoy» con la advertencia de que «dejaría de valer si el snapshot pasara a
   ser territorial para GORE»). Aplicar aquí la regla de la 0116 (callar M-03 y el
   denominador de M-05 cuando `porTerritorio` esconda alguna celda) oscurecería M-03 la
   mayoría de los meses —con 346 comunas, casi siempre habrá alguna celda bajo k— en un
   artefacto donde la resta no revela nada que la lista de necesidades no muestre.

Residual escrito: el `resto` publica `celdas` y `total` (S y n de las celdas escondidas,
sin identidad); la fórmula de §0 aplica al grupo. Ítem D-3 para el dueño (§5): si algún
día el snapshot deja de ser propio contexto (p. ej. lectura territorial del gobierno
regional), M-03/M-05 junto a `porTerritorio` hay que rehacerlos con la regla de la 0116.

## 4. Los sitios que ya tienen decisión del dueño o no usan estas funciones

- **0116 / `vt_procesos_que_observa` (modelo):** total sólo si `n_escondidas = 0`
  (`0116_….sql:255`). Cerrado; es la regla que #395 propone como corrección.
- **S-09/S-10 (`/admin/organizations/audit`, `/admin/memberships/audit`):** celdas por
  organización bajo k en `platform.admin`, SIN supresión complementaria, frente a
  totales conocidos (`/admin/metrics` y el filtro por organización del navegador). El
  dueño lo decidió explícitamente el 07-10-2026: «Acepta ambos huecos de #282… Sin
  supresión complementaria frente a /admin/metrics… Ambos dentro de platform.admin. Sin
  trabajo» (`gobernanza/DECISIONES_DUENO_2026-10-07.md`). No usa `suprimirConComplemento`
  (`admin.service.ts:244-253`); sin cambio.
- **S-05 (`/indicators/definitions/:code/comparison`):** esconde filas bajo k y publica
  `hiddenBySmallN` —un CONTEO de filas escondidas, no la suma de sus valores—; hoy
  devuelve como mucho la fila propia (inventario #332 S-05). No hay total del conjunto
  suprimido junto a celdas suprimidas; sin cambio.
- **Recuento público sin sesión:** no existe en este repositorio. `/health` es público
  pero sólo da latencias. La portada pública vive en `vt-landing` (inventario #332 §6.7:
  fuera de árbol, no inventariado).

---

## 5. Lo que queda para quien decide (no se contesta aquí)

| # | Pregunta | Por qué es del dueño | Coste de la alternativa |
|---|---|---|---|
| D-1 | ¿Se acepta explícitamente el residual de cotas en `byRegion` (celdas exactas con `S = n·(k−1)` para quien conozca el total del directorio)? | La vía del total es decisión suya (#281-A, C no construida). | Cerrarla = opción C (ubicación fuera del directorio) o no publicar ninguna celda regional. |
| D-2 | ¿Se publica el total de una región aunque tenga comunas bajo k? Hoy sí (#265), y ese total acota las comunas escondidas del filtro (§2). | Cambiarlo contradice la granularidad región de #265 y apaga la mayoría de totales del mapa en etapa temprana. | Suprimir el total regional mientras haya comunas bajo k + aceptar que el directorio sigue abierto. |
| D-3 | ¿El snapshot seguirá siendo propio contexto? Si algún día es territorial (p. ej. GORE), M-03/M-05 junto a `porTerritorio` hay que rehacerlos con la regla de la 0116 (§3). | Es la advertencia que el inventario #332 §5.4 ya dejó escrita. | Callar M-03 y el denominador de M-05 cuando `porTerritorio` esconda alguna celda. |
| D-4 | ¿`vt-landing` (fuera de este repo) publica algún recuento de plataforma? | Fuera de árbol; nadie lo ha inventariado (#332 §6.7). | — |

**Trinquete propuesto (criterio 3 de #395):** la prueba de cotas vive en
`apps/api/src/common/small-n.test.ts` («#395 · cotas») y fija la aritmética del agujero
contra las funciones reales; el pin «`byRegion` no publica un total» vive en
`network-http.test.ts`. Si alguien publica mañana un total junto a celdas de estas
funciones, la medición de #395 está a un `grep` de distancia y la regla a aplicar es la
de la 0116, citada en `small-n.ts`.

---

## 6. No medido

1. **Datos de producción:** no se consultó la base `vt`; cuántas organizaciones hay por
   región/comuna hoy y si alguna región real está cerca de `S = n·(k−1)` queda sin
   acreditar. En la base de desarrollo (`vt_dev`, 127.0.0.1:55432) el corpus es de
   pruebas y no representa ese riesgo.
2. **Ejecución:** este inventario se escribió leyendo código. Las suites que cierran los
   hechos citados se corrieron en la rama (ver el comentario de entrega de #395);
   cualquier afirmación distinta a «se leyó en el código» que no tenga suite citada
   queda como lectura estática.
3. **`vt-landing`:** no se revisó (está fuera del repo).
4. **Suites fuera de las tocadas por #395:** no se re-corrió la suite API completa en la
   ventana de este cambio; se midieron las suites small-N/red/umbral/snapshot tocadas o
   citadas (comentario de entrega).
