# Spec 004 — Las operaciones que #314 dejó sin pantalla

**Estado del slice:** propuesto · **Origen:** #314, interina del 07-10-2026 («todas reciben pantalla; ninguna se retira del contrato») y medición del 20-10-2026 de `scripts/check-rutas-huerfanas.mjs`.
**Formato:** el de spec-driven de este repo (Estado · Origen · Necesidad · Comportamiento · Criterio de aceptación · Fuera de alcance · Depende de · Verificado por). Los números S-012 en adelante no se reutilizan: S-011 ya es el aprendizaje operativo.
**Qué no cubre este slice:** quién postula a una práctica (sigue sin decidirse; la pantalla no ofrece «Postular»). La firma del indicador ya tiene pantalla (`/admin/indicadores`, #416) y no entra aquí.

El control imprime hoy 16 operaciones. Cada requisito de abajo se cierra cuando esa operación sale de la lista que espera a #314: o porque una pantalla la llama, o —sólo S-013— porque el motivo deja de ser «espera de #314».

---

## S-012 — Tiempos por estado de un objeto
**Estado:** propuesto
**Origen:** #314 · `GET /audit/:subjectType/:subjectId/times` · política `audit.view` · VT-BPM-008
**Necesidad:** quien mira el historial de un desafío quiere saber cuánto tardó en cada estado, no sólo qué pasó.
**Comportamiento:** en el historial del desafío (`ChallengeLifecycle`), una sección «Tiempos» pide esa ruta. El API sólo mide `subjectType=challenge` (`TIPOS_CON_TRANSICION` en `audit.controller.ts`); otro tipo responde 400 y no se le pide. Muestra cada estado con su duración. Si no hay transiciones, lo dice en texto. Un desafío de otra organización responde 404, igual que el historial.
**Criterio de aceptación:**
- [ ] Con sesión y contexto, abrir el historial de un objeto propio dispara `GET /audit/{tipo}/{id}/times` y pinta la duración de cada estado.
- [ ] Sin sesión, 401. Sin permiso `audit.view`, 403. Objeto ajeno, 404 indistinguible.
- [ ] `check-rutas-huerfanas` ya no lista esa ruta bajo #314.
**Fuera de alcance:** editar la bitácora; calcular los tiempos en el cliente.
**Depende de:** S-008. **Verificado por:** prueba de la pantalla y el control de rutas.

## S-013 — Cierre y estado de sesión que el producto ya resuelve
**Estado:** propuesto
**Origen:** #314 · `GET /auth/logout` · `GET /auth/status`
**Necesidad:** no hace falta una segunda forma de salir ni de saber si hay sesión. El producto cierra con `POST /auth/logout` y lee la sesión con `GET /session`.
**Comportamiento:** esas dos rutas siguen en el contrato. No ganan pantalla. El control deja de tratarlas como decisión pendiente de #314 y escribe el motivo: el cierre visible es POST y el estado visible es `GET /session`. `GET /auth/logout` sigue redirigiendo al mismo revocado que el POST.
**Criterio de aceptación:**
- [ ] Ninguna pantalla nueva llama a esas dos rutas.
- [ ] `POST /auth/logout` sigue siendo el cierre de la cuenta, y `GET /session` el estado.
- [ ] `check-rutas-huerfanas` ya no las cuenta entre las que esperan a #314.
**Fuera de alcance:** retirarlas del API. **Depende de:** S-001.
**Verificado por:** el control de rutas, más la prueba de cierre de sesión que ya existe.
**Decisión de este requisito:** se descartó darles pantalla. Volvería a ser lo correcto si un cliente externo dependiera de `GET /auth/logout` o de `GET /auth/status` y no pudiera usar el POST ni `GET /session`.

## S-014 — Alta y traslado en la taxonomía de capacidades
**Estado:** propuesto
**Origen:** #314 grupo 4a · `POST /capability-taxonomy` · `PATCH /capability-taxonomy/:id/parent` · política `platform.admin`
**Necesidad:** quien administra la plataforma arma el árbol de categorías. Hoy la web sólo lo lee.
**Comportamiento:** en `/admin/taxonomia`, sólo con `platformAdmin`, se crea una categoría (código y etiqueta) y se mueve bajo otro padre. El servidor rechaza el ciclo. Quien no administra no ve la entrada en el menú y recibe 403. La pantalla dice que el árbol lo ve la administración y no se publica solo.
**Criterio de aceptación:**
- [ ] Plataforma: crear un nodo devuelve 201 y aparece en el árbol. Moverlo bajo un padre devuelve 200. Moverlo bajo un descendiente no deja ciclo.
- [ ] Universidad, empresa y Secretaría Técnica: la ruta de la pantalla no se ofrece, y POST y PATCH responden 403.
- [ ] Operable por teclado. El control de rutas ya no lista esas dos operaciones bajo #314.
**Fuera de alcance:** borrar una categoría. **Depende de:** la lectura que ya hace `listTaxonomy`.
**Verificado por:** prueba HTTP de plataforma y de un rol sin ella, y prueba de teclado de la pantalla.

## S-015 — Serie propia y comparación territorial de un indicador
**Estado:** propuesto
**Origen:** #314 · `GET /indicators/definitions/:code/series` (`indicator.view`) · `GET /indicators/definitions/:code/comparison` (`regional.analytics.view`)
**Necesidad:** una organización quiere ver la serie de lo suyo. El gobierno regional y la plataforma quieren la comparación del territorio. Son dos lecturas distintas y no se mezclan.
**Comportamiento:** en `/indicators`, cualquier membresía ve la serie de su organización para un indicador, con `valor: null` cuando no hay dato. La comparación no se pinta ahí. En `/territorio/cifras`, quien observa (gobierno regional con relación vigente, o plataforma con contexto) ve la comparación; el resto recibe 403 y el menú no la ofrece. Una lista vacía no se dibuja como cero.
**Criterio de aceptación:**
- [ ] Membresía común: `GET …/series` 200 sólo con filas de su organización. `GET …/comparison` 403.
- [ ] Gobierno regional con observación, y plataforma con contexto: `GET …/comparison` 200. Sin contexto, la plataforma recibe `VT_CONTEXT_INVALID`.
- [ ] Sin dato, el valor es `null`, nunca 0. El control de rutas ya no lista las dos bajo #314.
**Fuera de alcance:** una lectura que cruce mediciones de otras organizaciones dentro de `series`. **Depende de:** #332 (I-11).
**Verificado por:** `analitica-territorial-http` más una prueba de la pantalla de indicadores.

## S-016 — Seguimiento de una práctica ya asignada
**Estado:** propuesto
**Origen:** #314 grupo 2, la parte que no es «postular» · `GET /internships/assignments` · `POST /internships/applications/:id/assignment` · `GET|POST /internships/assignments/:id/checkpoints` · `POST /internships/assignments/:id/actions/close`
**Necesidad:** cuando ya existe una postulación seleccionada, la organización que publica la práctica la asigna, anota hitos y la cierra. Hoy esas rutas no tienen pantalla.
**Comportamiento:** en Prácticas y tesis, quien tiene `internship.manage` asigna una postulación seleccionada (fechas y tutor), ve la lista de asignaciones, registra un hito y cierra la asignación. Quien sólo tiene `internship.view` ve la lista y los hitos y no ve asignar ni cerrar. El hito no se edita: se añade otro. Cerrar dice qué pasa y pide confirmación.
**Criterio de aceptación:**
- [ ] Con una postulación seleccionada de la organización, asignar crea la fila y la lista la muestra.
- [ ] Registrar un hito lo agrega; un segundo hito no borra el primero.
- [ ] Cerrar deja la asignación cerrada y un segundo cierre no la reabre en silencio.
- [ ] Otra organización recibe 404 al pedir esa asignación. El control de rutas ya no lista estas cinco bajo #314.
**Fuera de alcance:** quién puede postular, y el botón «Postular». **Depende de:** la lista de oportunidades que ya existe.
**Verificado por:** prueba HTTP de los cinco verbos y prueba de la pantalla.

## S-017 — Ficha y edición de un activo de conocimiento
**Estado:** propuesto
**Origen:** #314 · `GET /knowledge/assets/:id` (`knowledge.view`) · `PATCH /knowledge/assets/:id` (`knowledge.manage`)
**Necesidad:** del listado de conocimiento se abre un activo, y quien lo administra corrige título o texto. Hoy el listado no lleva a la ficha.
**Comportamiento:** la fila del listado es un enlace a `/knowledge/[id]`. La ficha muestra el activo. Quien tiene `knowledge.manage` edita y guarda; el texto dice quién puede verlo. Quien no administra ve la ficha y no el formulario. Un activo de otra organización es 404.
**Criterio de aceptación:**
- [ ] El enlace de la fila abre la ficha y esa pantalla llama a `GET /knowledge/assets/{id}`.
- [ ] Guardar con permiso llama a `PATCH` y el cambio se vuelve a leer. Sin permiso, no hay formulario y el PATCH responde 403.
- [ ] Activo ajeno: 404. El control de rutas ya no lista esas dos bajo #314.
**Fuera de alcance:** publicar, retirar y registrar una lección (esas rutas no están en esta falta). **Depende de:** el listado de activos.
**Verificado por:** prueba de la ficha y de un activo ajeno.

## S-018 — Editar una fuente de financiamiento
**Estado:** propuesto
**Origen:** #314 · `PATCH /funding/sources/:id` · política `funding.manage`
**Necesidad:** quien administra el catálogo corrige el nombre o el dato de una fuente que ya existe. Hoy puede crearla y no editarla desde la pantalla.
**Comportamiento:** en `/funding`, junto a la fuente, quien tiene `funding.manage` abre la edición, guarda y ve el valor nuevo. Quien no lo tiene no ve el control y recibe 403. Una fuente de otra organización es 404.
**Criterio de aceptación:**
- [ ] Guardar llama a `PATCH /funding/sources/{id}` y la lista muestra el nombre nuevo.
- [ ] Sin `funding.manage`, 403 y el control no está en la pantalla.
- [ ] El control de rutas ya no lista esa operación bajo #314.
**Fuera de alcance:** editar un instrumento (si la pantalla ya lo hace, no se reabre aquí). **Depende de:** el alta de fuentes que ya existe.
**Verificado por:** prueba HTTP del PATCH y prueba de la pantalla.

## S-019 — Sumar un participante a una reunión
**Estado:** propuesto
**Origen:** #314 · `POST /meetings/:id/participants` · política `meeting.manage`
**Necesidad:** quien gestiona la reunión suma a una persona de la organización. Hoy la pantalla puede listar participantes y no puede agregar uno.
**Comportamiento:** en la reunión, quien tiene `meeting.manage` elige un miembro de la organización y lo agrega. La lista se vuelve a pedir al servidor. No se escribe un nombre suelto: el participante es una membresía. Quien no gestiona no ve el control y recibe 403. Una reunión ajena es 404.
**Criterio de aceptación:**
- [ ] Agregar llama a `POST /meetings/{id}/participants` y la persona aparece en la lista.
- [ ] Sin `meeting.manage`, 403. Reunión de otra organización, 404.
- [ ] El control de rutas ya no lista esa operación bajo #314.
**Fuera de alcance:** quitar un participante, si el API no lo ofrece. **Depende de:** la ficha de reunión que ya lista participantes.
**Verificado por:** prueba HTTP del POST y prueba de la ficha.
