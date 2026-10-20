# Decisiones interinas del supervisor — 07-10-2026

**Por orden del dueño (07-10-2026, en sesión):** «ya conoces el requerimiento, la
definición, sólo son lentitudes o detenciones inútiles. Hay que resolver todos
los issues pendientes y comenzar a probar flujos reales, desde cada rol
existente.»

Mismo método que el 02-10 (0081, 0082, #281, #282): ante cada duda se toma **la
opción más protectora y reversible que no rompe lo que hoy funciona**, se
escribe y se construye. El dueño ratifica o cambia cada una cuando quiera; hasta
entonces rigen. Asiento: LEDGER L-188.

## #325 · Permisos por actor (P-32)

| # | Decisión interina | Por qué ésta | Qué destraba |
|---|---|---|---|
| I-1 | **El guión «—» significa «esta regla no lo regula».** Cada actor conserva lo que hoy tiene sobre lo de **su propia** organización; la regla sólo añade o restringe lo que nombra | Leerlo como «no entra» quitaría a empresa y universidad sus propios procesos y cifras, que el producto ya les da y `definicion/` no les niega. Es la lectura que no destruye nada | #332 no retira tableros: añade la vista territorial |
| I-2 | **«Gobierno regional» en la tabla es GORE**: organización `kind = estado` con relación de **observación**. La Secretaría Técnica (`operador`) no entra en esa fila y conserva su bandeja de admisibilidad (ratificada hoy). CORFO y SERCOTEC son `estado` que **publican financiación** y no observan | El dueño ya separó el 06-10 a quien observa de quien publica (#13). Se distinguen **por relación**, sin rol nuevo ni valor nuevo de `kind` | #327, #331, #332 |
| I-3 | **Las personas de una organización `estado` llevan el rol `gestor_regional`.** El catálogo sigue en tres roles | «Tres ids de membresía, ni uno más» (`PROMPT_NUBLE.md`) | #333 |
| I-4 | **El permiso se decide con rol y tipo de organización atados:** `empresa` → `representante_empresarial`; `universidad` → `gestor_institucional`; `operador` y `estado` → `gestor_regional`. La base lo impone para las membresías nuevas; las existentes que no encajen se listan, no se corrigen solas | La regla del dueño está escrita por tipo de organización; cumplirla sólo por rol no la garantiza (#333) | #330, #333 |
| I-5 | **Una necesidad ajena se ve desde que está `converted`**, no antes, y sólo dentro de la **misma región** (la regla territorial de 0081 y 0083: si ambas organizaciones declaran región, tienen que coincidir). La ven la universidad y GORE, en listado y en ficha, sólo lectura. El borrador nunca sale de la empresa | «Convertir ya es un acto explícito» (dueño, 02-10, 0083). No rompe «guardar ≠ publicar» y no exige un botón nuevo | #327, #329 |
| I-6 | **El alcance es la región, no un «ecosistema».** No se crea la entidad ecosistema; `organization.ecosystem_id` queda sin uso. Donde hoy dice «visible para el ecosistema», el alcance pasa a ser la región | El catálogo de regiones y comunas existe y ya gobierna 0081 y 0083; el ecosistema no tiene tabla ni datos y habría que inventar a quién pertenece cada organización | #326 se cierra como no planificada; #331, #332 |
| I-7 | **No se construye la acción de publicar una necesidad.** `need.visibility` sigue sin gobernar nada | Con I-5 el acto de compartir es convertir. Un segundo acto sería una decisión de producto nueva | #328 se cierra como no planificada |
| I-8 | **La universidad sólo lee la necesidad de la empresa; no la estructura.** Estructura las de su propia organización | La regla del 05-10 dice «las ve»; estructurar sería escribir en la fila de otra organización | #329 |
| I-9 | **Capacidades creadas por quien no es universidad: se conservan y quedan congeladas** (se leen, no se editan ni se crean nuevas). No se borra ni se reasigna nada. La empresa ve las capacidades compartidas de su región | Es lo único que no pierde datos | #330 |
| I-10 | **Procesos: GORE ve sólo los que llegaron a invitación** (el desafío, la invitación y su estado), nunca los candidatos que una institución evaluó y descartó. La universidad ve el proceso en el que fue **invitada**, no aquél en que su capacidad fue candidata sin invitación | `0014_matching.sql:172` dejó escrito que las alternativas que evalúa una institución son información suya | #331 |
| I-11 | **Analítica: cada organización sigue viendo las cifras de la suya. La vista agregada del territorio es de GORE** (y de la administración de plataforma), siempre con k = 5 | Se sigue de I-1; lo exclusivo del gobierno es el agregado | #332 |
| I-12 | **El gobierno regional no escribe:** no crea ni edita necesidades, capacidades ni procesos | El dueño: «el gobierno regional sólo observa» (#13) | celdas 27 a 36 de `data/roles.md` §8 |

Fuera de estas decisiones, a propósito: de quién es la fila del proyecto, qué es
«recursos invertidos» y si quien financia ve los proyectos que financia. Es el
modelo de actores públicos y no bloquea ninguna issue abierta hoy.

## #320 · D-1 a D-14

| # | Decisión interina |
|---|---|
| D-1 | `/red` **no nombra** a la organización más conectada: es un ranking entre organizaciones (P-16) |
| D-2 | Sí: un solo criterio. Los totales entre organizaciones se callan salvo que pasen por `common/small-n.ts` |
| D-3 | Dos bases locales, y `pnpm preflight` mide el esquema de las dos |
| D-4 | **Sigue siendo del dueño:** qué comuna es cada una de las 12 necesidades de producción sólo lo sabe una persona. No se adivina |
| D-5 | El API rechazará `territory` en texto sin código de comuna **después** de D-4. Hasta entonces, igual que hoy |
| D-6 | El arnés `apps/api/src/demo` se queda fuera de producción (ya lo está). `seed-demo-operadores.sql`: se mide en producción, sólo lectura, cuando el dueño ordene tocar producción; si está cargado, se retira en esa misma ventana |
| D-7 | El CHECK duplicado de `membership.role` se quita en la próxima migración que toque esa tabla (la de #333) |
| D-8 | `GET /admin/platform` deja de dar el número de administradores a quien no administra |
| D-9 | Los tipos de la web se **comparan** con el contrato en una prueba; no se generan |
| D-13a | **La necesidad no lleva rubro en esta versión.** La pregunta de negocio «por comuna y por rubro» queda sin su segunda mitad y así se dice donde se sirva. Falta un catálogo decidido y no se inventa uno |
| D-13b | **La necesidad no lleva contacto.** Es un dato personal sin finalidad escrita (`data/privacidad.md`) |
| D-14 | El estado «estructurada» **se conserva** en el modelo y no se cuenta como activo mientras ningún flujo lo produzca. Retirarlo es una migración que hoy no arregla nada |

## #314 · 24 operaciones del API sin pantalla

**Todas reciben pantalla; ninguna se retira del contrato.** Orden: (1) incidentes
de seguridad —registrar, decidir la notificación, cambiar el estado—, por la Ley
21.719; (2) postular a prácticas y tesis, que hoy deja listas sin filas posibles;
(3) lecciones; (4) taxonomía de capacidades, firma de indicador y edición de
instrumento. Cada grupo es una issue de construcción.

## #319 · `braces`, sin versión parcheada

**Opción A:** `pnpm.auditConfig.ignoreGhsas` con este único aviso, motivo y fecha
de revisión (**19-10-2026**) escritos. Es la opción que el supervisor
independiente no aprobó «como corrección»; se toma como **aceptación temporal de
riesgo por orden del dueño**, no como arreglo:

- `braces` sólo entra por herramientas de desarrollo; ningún camino recibe
  patrones de un cliente (inventario del 05-10 en la issue).
- Mantener el paso en rojo ya escondió avisos nuevos dos veces (#340 el 06-10 y
  `sharp` el 07-10): hoy protege menos en rojo que en verde con un aviso
  nombrado.
- Se revierte con una línea.

## Lo que sigue siendo del dueño

No se puede derivar ni deshacer: la cuenta de prueba de producción (#67); D-4;
`GEMINI_TIER=paid` en producción; correr `consulta-fk-violadas.sql` en producción
(#339); migrar la base y desplegar el API.

## Añadidas el 09-10-2026 (CONTRA de #330 y #344 punto 2; a ratificar por el dueño)

| # | Decisión interina | Por qué ésta | Qué se desharía si el dueño decide otra cosa |
|---|---|---|---|
| I-13 | **Editar el contenido de una capacidad `validada` o `rechazada` la devuelve a `declarada`** y limpia el sello de validación | La firma de quien validó no puede quedar sobre un texto que no vio | La regla en `capability.service.ts`; las filas vueltas a `declarada` habría que validarlas otra vez |
| I-14 | **Una capacidad sin autor no se valida desde la aplicación** (403; lo resuelve la administración de la plataforma) | Sin autor no se puede comprobar la segregación. Medido el 09-10 en la copia de producción: 6 capacidades, ninguna sin autor | Sólo la condición del servicio |
| I-15 | **La autora puede pasar su capacidad a `en_revision`**; no puede ponerla en `validada` ni `rechazada`. Queda pendiente del dueño qué hace una universidad con un solo gestor institucional | Pedir revisión no es validarse | La condición del servicio |
| I-16 | **Editar una capacidad es una página (`/capabilities/[id]/editar`), no un modal** | CLAUDE.md: el modal es sólo para confirmar lo irreversible | La página; volver al modal sería contra la regla |

## Revisadas por el concilio el 09-10-2026 (acta: `gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`)

Las cuatro de arriba las escribió el orquestador solo. El concilio (backend,
frontend, ui-ux, bi y CONTRA; tres etapas) las revisó el mismo día. **Manda esta
tabla sobre la anterior.** Siguen siendo interinas, ahora del concilio, a
ratificar por el dueño.

| # | Queda así | Voto |
|---|---|---|
| I-13 | **Modificada.** Editar una capacidad validada o rechazada la devuelve a «declarada» **sólo si algún valor difiere de verdad**; también desde «en revisión». El evento deja en `detail` un código de sello anulado y la pantalla lo dice al volver al listado | 5 de 5 |
| I-14 | **Confirmada**, con una corrección: el mensaje no promete que «lo resuelve la plataforma», porque hoy ninguna ruta de plataforma valida capacidades | 5 de 5 |
| I-15 | **Confirmada con tres condiciones:** quien editó por última vez tampoco valida; la autora no deshace un dictamen ajeno (ni quita un sello que puso otra persona ni revierte su rechazo); y pedir revisión tiene control en pantalla. Con un solo gestor, la capacidad queda sin validar hasta que la plataforma dé un segundo gestor (L-196), y el error dice ese paso. No se abre una ruta de plataforma: exigiría una política RLS nueva, que es del dueño | 5 de 5 |
| I-16 | **Confirmada:** la edición es una página propia | 5 de 5 |

**No decidido por el concilio, va al dueño:** si pedir revisión debe subir el
puntaje de una capacidad (hoy «en revisión» puntúa 0,60 frente a 0,30; los
pesos son P-03), y qué se hace con las 2 capacidades de la empresa que están
validadas y selladas por su propia autora, congeladas por I-9.

## Ratificadas por el dueño el 13-10-2026

**I-5 e I-6**, en sesión («ratifico I-5 e I-6»). Dejan de ser interinas. Detalle
y lo que la ratificación no cubre (gobierno regional sin organización `estado`,
región sin declarar): `gobernanza/DECISIONES_DUENO_2026-10-13.md`. LEDGER L-206.

## Interinas del concilio del 13-10-2026 (noche), a ratificar por el dueño

Acta: `gobernanza/gates/CONCILIO_2026-10-13_NOCHE_ACTA.md`. Asiento: LEDGER L-216.

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-17 | El texto original de una necesidad (`originalText`) y el origen de sus campos no se envían a quien la lee por el alcance de región; la dueña y el operador que revisa la admisibilidad los conservan (#329) | 5 de 5 | Una condición en `getNeed` (`needs.controller.ts`) y el aviso de la ficha |
| I-18 | «Quien presenta no decide» alcanza también a quien registró la necesidad de origen, no sólo a quien creó el desafío; quien envió a revisión queda fuera hasta que exista `submitted_by` (#350) | 5 de 5 | Una condición en `presentoLoQueSeRevisa` (`quien-decide-admisibilidad.ts`) |

## Interina del concilio del 14-10-2026, a ratificar por el dueño

Acta: `gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`, sección #357 (etapa 2: 5 de 5
con la opinión A; la objeción CONTRA de qa, adoptada, reemplaza el punto 1 de la
recomendación interina de la issue). Construida en la rama `claude/357`; no está
integrada ni desplegada. La 0096 no está aplicada en producción.

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-19 | **Sólo responde la invitada.** Mientras no se decida #357 junto con #351 (quién invita cuando invite la Secretaría Técnica), la organización que invita ya no registra «aceptó» o «rechazó» en nombre de la invitada: el API le responde 403 con qué pasó y qué hacer, sin escribir nada, sea cual sea el estado de la invitación, y la pantalla no ofrece esos botones y dice «La responde la organización invitada». La única excepción es la invitación que una organización se hizo a sí misma: ahí quien invita es la invitada. En la base, una respuesta va **en plazo** también para quien invita (el que tenía la invitación y el que queda escrito) y **después del envío** (CHECK `responded_at >= sent_at`): migración 0096. **La nota de la respuesta** no sale en la copia de datos (`GET /mi-organizacion/datos`) de la organización que no la escribió. Reinvitar y retirar: sin cambios hasta decidir. Corregir una respuesta ya dada: no (ya lo impedía la 0089) | 5 de 5 | **API:** la condición marcada «I-19» en `responderInvitacion` (`match.service.ts`); quitarla devuelve la ruta de quien invita tal como estaba (con C-2). **Pantalla:** los dos botones y el formulario de la nota en `ChallengeMatching.tsx`, y los textos de quién lee la nota en `InvitacionesRecibidas.tsx` y `ConfirmarRechazoDeInvitacion.tsx`. **Copia de datos:** la entrada `response_note` de `inventario-organizacion.ts`. **Base (0096), independiente del resto:** el CHECK se retira con un `DROP CONSTRAINT`; la guarda de plazo, volviendo a crear la función de la 0094. Nada de esto pierde datos: las respuestas registradas por quien invita antes de I-19 siguen en la base con su lado (`quien_invita`) y la pantalla las sigue diciendo como lo que son |

**Lo que I-19 deja abierto y no se construyó:**
- Para que la nota la lea «la otra parte», como dice el acta, hace falta una vista
  de la invitación que no sea un listado. Hoy la nota de la invitada no la lee
  nadie más que la invitada.
- ~~La base sigue admitiendo por SQL que quien invita registre una respuesta~~
  Cerrado el 14-10-2026 tras el CONTRA del PR #365 (hallazgo A): la **0098** exige
  I-19 también en la base, al responder y al insertar la invitación ya
  respondida (restricción `collaboration_invitation_solo_responde_la_invitada`).
  Se deshace volviendo a crear la función de la 0096. Lo que la dueña conserva
  por SQL: reabrir una respondida y mover el plazo (C-7, sin decidir); ya no
  responderla.
- ~~La invitación a sí misma no tiene botón en la pantalla~~ Cerrado el mismo día
  (hallazgo B): el listado de candidatos trae `invitationToOwnOrganization` y
  `ChallengeMatching` ofrece «Aceptar la invitación» y «Rechazar la invitación»
  sólo en ese caso. Se deshace quitando esa rama y el campo.
- Reinvitar tras un rechazo, retirar una aceptada (C-7) y a quién se atribuye la
  invitación cuando invite la Secretaría Técnica (#351): del dueño.

## I-20 a I-27 — #335 §8, la segunda barrera de la necesidad (concilio del 15-10-2026)

Decididas por el concilio del 15-10 (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`), por orden del dueño de que el concilio resuelva también lo humano. Opinaron `backend`, `bi` y `qa` en CONTRA. Ninguna contesta P-04, P-32, P-03 ni P-16. Todas esperan ratificación.

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-20 | Retención: se conserva toda la historia, sin cascada; la clave real de `field_origin` no entra, y si entra, sin acción (nunca en cascada) | 3 de 3 | Añadir la clave con la variante B |
| I-21 | La aplicación no borra necesidades (`REVOKE DELETE`); se retiran por estado | 3 de 3 | `GRANT DELETE ON need TO vt_app_runtime` |
| I-22 | El **texto original** (`original_text`) de la necesidad es inmutable para la aplicación por privilegio de columna, nunca por disparador (deja libre la rectificación legal). `title` y `description` siguen editables: los escribe el guardado (S-005). Rectificado el 15-10 (acta §7) | 3 de 3 | `GRANT UPDATE (original_text)` |
| I-23 | No se reconvierte: un solo desafío por necesidad, índice incondicional | 2 de 3 (`qa` en contra: prefería el parcial) | `DROP INDEX` y crear el parcial de §4.2; antes, P-03 fija que M-06 mide la primera conversión |
| I-24 | El original de una necesidad sin texto es el del alta, aunque sea nulo; no se rellena | 3 de 3 | Columna nueva con el primer texto con contenido |
| I-25 | Una fila que viola en producción aborta el paso y se nombra; no se corrige ni se retira; el paso 0 se mide antes, en sólo lectura | 3 de 3 | Guion versionado de corrección, declarado en las exclusiones de las métricas |
| I-26 | Publicar o compartir no existe: `visibility` cerrada en alta y edición | 3 de 3 | `GRANT UPDATE (visibility)` en la migración del acto (#328) |
| I-27 | Nadie escribe historia sobre una necesidad ajena: la función compara siempre la organización. Reemplaza la resolución del 06-10 | 3 de 3 | `CREATE OR REPLACE` de la función con la rama `OR vt.alcance` |

## I-28 — #377: convenio y postulación sólo enlazan un proyecto de su organización (15-10-2026)

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-28 | Un convenio (`agreement_project`) y una postulación (`funding_application.project_id`) sólo enlazan un proyecto de su misma organización. Hoy el API ya lo exige (`agreement.service.ts:156,441`, `funding.service.ts:474-478`). La base no lo exigía: como `vt_app_runtime`, C enlazaba el proyecto de A. Ningún documento de `specs/`, `docs/adr/` ni `data/` dice que un convenio o postulación ampare un proyecto ajeno (VT-M06-RF-002/005 y VT-ES-0040 hablan de relacionar organizaciones, no de amparar el objeto de otra) | Empate (`backend`: dejarlo abierto; `qa` en CONTRA: cerrarlo). Desempata quien preside con la regla del dueño del 07-10, la opción más protectora y reversible | Migración 0110: `DROP CONSTRAINT` de la clave compuesta de `funding_application` y `DROP/CREATE POLICY` de las dos políticas de `agreement_project` con su forma de la 0084. Antes de aplicarla, medir en producción los dos informativos de D9 |

## I-29 e I-30 — concilio del 15-10-2026 (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`)

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-29 | #355: el gobierno regional se reconoce por una relación `regional_observation` que escribe sólo la administración de la plataforma. La región va fijada en la relación y el alcance de sesión es propio (`observacion`). Lee sólo las necesidades `converted` de su región, con ficha mínima (título, estado, región), sin hijas ni exportación. Producción: 0 filas hasta que se marque un gobierno regional real | 3 de 3 (B); la forma es la del CONTRA | Revocar la relación, o `DROP POLICY` de la lectura |
| I-30 | #314 g2: `apply` responde 403 hasta que el dueño decida quién postula. La base fija como inmutables la identidad y el contenido de la postulación y deja a cada parte sólo su transición. La empresa no ve el nombre antes de seleccionar. La portabilidad no saca datos personales ajenos | 2 de 3 en cerrar (`backend` prefería abrirla sólo a universidades); desempata la regla del 07-10 | Quitar la guarda 403 de `apply`. El disparador y la ocultación del nombre se mantienen: son correcciones |

| I-29b | #355, H8 del CONTRA de la web: un solo organismo observador vigente por región. Otorgar una segunda relación en la misma región (comparación `lower(btrim())`) da 409 «revoca primero esa relación», con candado por región en el servicio | Concilio del 15-10, por quien preside, con la regla del 07-10 | Quitar la comprobación del servicio (`otorgarObservacion`) |

## I-31 a I-33 — concilio del 15-10-2026, noche (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_314_391_384.md`)

| # | Decisión interina | Voto | Qué se desharía si el dueño decide lo contrario |
|---|---|---|---|
| I-31 | #314 g3/g4: pantalla para lecciones, taxonomía e instrumento, cada una con su endurecimiento: bitácora, topes, ciclo bajo candado y el sello de verificación que se limpia al cambiar el contenido. La firma del indicador no tiene pantalla hasta exigir las cuatro piezas, impedir que se vuelva a firmar una retirada (API y base, 0114) y registrar en la bitácora | 3 de 3 | Ocultar las rutas en la web. Los endurecimientos se quedan |
| I-32 | #391: `comuna_cut` y la cobertura sólo las escribe la plataforma, también en la base (0115) | 3 de 3 | Otra migración que devuelva la condición de la 0113 y la política de la 0062 |
| I-33 | #384: el conflicto de la Secretaría Técnica oferente se hace visible (`offeredByManager`, `selfOffer` en la bitácora, marca en la web); no se bloquea. Compatible con «Sin regla por ahora» | 3 de 3; el CONTRA pone una condición: que la empresa decida después de ver la marca | Quitar el campo y la etiqueta |
| I-34 | #331: el gobierno regional ve, de los desafíos `published` o `closed` con invitación de su región, el título, el estado, la región, las fechas y los recuentos de invitaciones por estado con small-N (el total sólo si no hay celdas escondidas). Ni candidatos ni sus recuentos: manda I-10. Ni nombres, ni textos, ni personas | Quien preside, por la regla del 07-10; corrige la primera forma, que contaba candidatos | Migración nueva que retire la función `vt_procesos_que_observa` o amplíe lo que devuelve |
| I-35 | #332 pieza C (0117): el agregado del territorio. Lo ve el gobierno regional (`estado` con relación vigente en `regional_observation` y alcance `observacion`; CORFO y SERCOTEC sin relación, nada) y la plataforma por `enPlataforma`, con el mismo k. Sólo M-03, M-04 y M-05 de empresas, por región de la comuna del catálogo («Sin ubicar» si no hay), últimos 12 meses en UTC, rotulado PROPUESTA. Una celda se publica con k o más organizaciones **y** k o más casos (k = max(umbral, 5)), con supresión complementaria por métrica y mes; n se cuenta desde `need` y `challenge`, nunca desde `sample_size`. `indicator.record` da 403 a toda `estado` (6.4) | Quien preside, por la regla del 07-10, con las recomendaciones de §6 del inventario de #332 | Revocar la relación, `DROP FUNCTION vt_indicadores_del_territorio(integer, integer)` en una migración nueva, o quitar el bloque 6.4 del guard |

## Ratificadas por el concilio del 15-10-2026 (tarde), por mandato del dueño

Acta: `gobernanza/gates/CONCILIO_2026-10-15_ACTA_DECISIONES_PENDIENTES.md` (D6). El dueño puede revertir cualquiera. Ratificar no autoriza ninguna migración retenida.

- **Ratificadas:** I-1, I-2, I-3, I-7, I-8, I-9, I-10, I-12, I-13 a I-16 (forma del 09-10), I-17, I-18, I-20, I-21, I-22, I-24, I-25, I-26, I-27.
- **Ratificada con condición:** I-11 (k = 5, grano región; ninguna comparación entre organizaciones fuera de `small-n.ts`).
- **Ratificada en su regla (3–2):** I-4, para altas nuevas; las 4 membresías fuera de regla siguen siendo del dueño (D-6).
- **Siguen interinas:** I-23 (hasta la nota de M-06 en P-03), I-28 (4–1), I-29, I-30.
- **Concordancia** con el concilio de la otra sesión del mismo día (I-31, I-32, I-33): I-33 es la opción B de D3 (#384); I-31 coincide con D4 en lecciones e instrumento y endurece la firma del indicador. Donde difieran, manda la más protectora, y ante la duda la posterior.
