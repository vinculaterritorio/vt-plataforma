# Concilio del 14-10-2026 · #355, #357, #359 y #314

Preside la sesión principal (Claude, Opus 5.5), sin opinar. Se siguió el modelo de tres etapas (LEARN-067, `karpathy/llm-council`):
- **Etapa 1:** opiniones independientes de `backend`, `frontend`, `bi`, `ui-ux` y `qa`, este último como CONTRA.
- **Etapa 2:** revisión cruzada anónima, en la que cada rol ordena las opiniones A a E (`.worktrees/concilio-2026-10-14-etapa1.md`, sin versionar). Correspondencia, que sólo conoce quien preside: A = qa, B = bi, C = backend, D = ui-ux, E = frontend.
- **Etapa 3:** esta síntesis.

Todo se hizo en sólo lectura: no se corrió ninguna suite ni se tocó producción. Lo que aquí se recomienda **no se construye hasta que el dueño responda**.

## Órdenes de la etapa 2

| Decisión | backend | frontend | bi | ui-ux | qa |
|---|---|---|---|---|---|
| #359 | C>A>E>B>D | C>A>E>D>B | A>C>B>D>E | A>C>E>D>B | A>C>E>B>D |
| #355 | C>A>B>E>D | B>C>A>E>D | A>C>B>E>D | C>A>B>E>D | C>A>B>E>D |
| #357 | A>C>E>D>B | A>E>D>C>B | A>C>B>E>D | A>C>E>B>D | A>C>E>D>B |
| #314 | A>C>D>E>B | D>A>E>C>B | B>C>A>E>D | D>E>A>C>B | A>C>D>B>E |

## #359 · La Secretaría Técnica de producción pasa de `estado` a `operador`

**Recomendación del concilio (5 de 5 en el fondo; el procedimiento lo zanjó la etapa 2):**
- Se hace con un **guion revisado, en una sola transacción, con postcondición, ensayado sobre una copia fiel**. **No** con una migración sellada: una migración corre también sobre bases vacías, donde ese id no existe (C, aceptado por backend, frontend, ui-ux y qa contra B y E).
- Antes, en sólo lectura sobre producción: necesidades, desafíos y capacidades de la Secretaría, y las sesiones vivas de sus cinco personas.
- Orden dentro del guion:
  1. revocar las cinco membresías (suspender no basta);
  2. cambiar el tipo;
  3. reactivar las tres `gestor_regional`, **sólo las que el dueño confirme**.
- La `gestor_institucional` y la `representante_empresarial` quedan revocadas, sin borrarse. La primera se reemite como `gestor_regional` sólo si el dueño lo confirma.

**Verificado contra el árbol:** el disparador de la 0085 (`0085_rol_y_tipo_de_organizacion_van_atados.sql:257-266`) bloquea el cambio de `kind` si queda alguna membresía con `status` distinto de `revoked` o cualquier `need`. Desafíos y capacidades no los cuenta.

**Objeción CONTRA (textual, qa):** «El disparador de la 0085 sólo cuenta membresías no revocadas y necesidades: suspender no basta, y los desafíos y capacidades de la Secretaría cambiarían de tipo sin que nada lo detenga; el guion debe medirlos y abortar».

**Resolución:** se adopta. El guion mide `need`, `challenge` y `capability` de la organización y aborta nombrándolos si hay alguno que el dueño no haya resuelto.

**Lo que decide el dueño:**
- a qué persona corresponde cada una de las cinco membresías y cuáles se reactivan;
- qué se hace con lo que la Secretaría haya escrito, si escribió algo;
- la autorización del acto en producción.

**Va primero:** desbloquea la admisibilidad (0081), el catálogo (0088), la cadena #351 → #352 → #353 → #358 y #355.

## #355 · Cómo se reconoce al gobierno regional

**Recomendación del concilio (5 de 5): la opción B.**
- Es una **relación propia de observación**, no una columna de `organization`. La escribe sólo la administración de la plataforma, registra en la bitácora quién y cuándo (sólo identificadores), y da una lectura `FOR SELECT` sin `WITH CHECK` sobre lo `converted` de su región.
- Está cerrada por defecto y exige la región **declarada en las dos partes**. La comparación actual con `lower(btrim())` deja pasar si falta (bi, verificado).
- Se hace **después de #359**. La pantalla declara la lectura («la ve el gobierno regional de Ñuble»), y no se muestra ningún sello antes de que exista la relación (frontend, etapa 2).

**Objeción CONTRA (textual, qa):** «Ninguna prueba de observación cuenta si los datos no tienen un GORE real y un segundo `estado` que deba recibir 0 filas».

**Resolución:** se adopta como criterio de aceptación. Hoy no existe en producción ninguna organización que sea el GORE; ese dato no se ha medido en esta sesión.

**Lo que decide el dueño:**
- qué organización real es el GORE;
- qué viaja en la ficha a quien observa (¿el texto original?, ¿los documentos?);
- si CORFO o SERCOTEC observan alguna vez.

Peso de lo que se construiría: L.

## #357 · Qué puede hacer quien invita con la respuesta de la invitada

**Recomendación del concilio** (etapa 2: 5 de 5 ponen primera la opinión A). La etapa 1 estaba dividida: cuatro roles con la interina y uno con A.
- **Mientras no se decida junto con #351, sólo responde la invitada.** Se retira «Registrar que aceptó / rechazó» del lado de quien invita. Con #351 quien invita pasa a ser la Secretaría Técnica, y entonces registrar en nombre de la invitada dejaría que un tercero aceptara por otra organización. Además, `responded_side` tiene dos lados para lo que serían tres partes.
- Se añade en la base el **CHECK `responded_at >= sent_at`** y la **guarda de plazo** en el disparador (hoy, por SQL, se puede dar por aceptada una invitación vencida, `0094:51`). Producción tenía 0 invitaciones en la medición de la 0089: el cambio es barato, pero hay que volver a medirlo antes.
- **La nota de la respuesta** la leen sólo las dos partes de esa invitación. No sale en listados ni en la copia de datos de otra organización (`GET /mi-organizacion/datos`). La pantalla dice quién la leerá.
- Reinvitar y retirar: nada hasta decidir. Corregir una respuesta ya dada: no.
- No se calcula ninguna métrica de invitaciones mientras tanto (bi).

**Objeción CONTRA (textual, qa):** «Mientras no se decida #351, registrar la respuesta en nombre de la invitada no es protector ni reversible: lo protector es que sólo responda la invitada».

**Resolución:** se adopta. Reemplaza el punto 1 de la recomendación interina de la issue.

**Lo que decide el dueño:** reinvitar y retirar; y, con #351, a quién se atribuye la invitación cuando invita la Secretaría.

Peso: M.

## #314 · 24 operaciones del API sin pantalla

**Recomendación del concilio** (la etapa 2 concilia el «ahora» de C y E con la «decisión» de A):

| Grupo | Recomendación |
|---|---|
| 1 · Incidentes | Está en `main` (`f1558dc`). Lo cierra la sesión principal con un recorrido en navegador. Se suma un filtro de datos personales en el texto libre (Ley 21.719) |
| 2 · Prácticas y tesis | **Decisión del dueño antes de construir: quién postula.** Mientras tanto, y de inmediato: el vacío dice «La postulación todavía no está disponible en la plataforma»; se corrige la bajada de `internships/page.tsx:53`; y se retiran los botones sobre postulaciones que nadie puede crear (`InternshipsList.tsx:204-284`). El menú `SideNav.tsx:266-267` promete hoy lo que no se puede hacer |
| 3 · Lecciones | Construcción, después (peso S): dentro de la organización, sin métricas |
| 4 · Taxonomía, firma, instrumento | Después. **La firma** se reserva a `platform.admin`, pero antes `firmarDefinicion` debe exigir denominador, exclusiones, frescura y fuente (`indicator.service.ts:406-414` sólo exige numerador y ventana), y firmar debe ser versionado, no un `UPDATE` (bi). **El instrumento** se hace después de #359. **La taxonomía**, como página de administración |
| Rutas `GET /auth/logout` y `GET /auth/status` | No se retiran dentro de #314. Las llaman pruebas del API y del e2e (frontend, etapa 2). Si se retiran, es una pieza aparte |

**Objeción CONTRA (textual, qa):** «El grupo 2 no lleva pantalla mientras `internship.service.ts:256-260` acepte cualquier `person.id` del cliente, sin pertenencia ni consentimiento: primero se cierra ese hueco con su prueba entre organizaciones, luego la pantalla».

**Resolución:** se adopta. Verificado: `internships.controller.ts:137` toma `applicantPersonId` del cuerpo y `internship.service.ts:256-260` sólo comprueba que la persona exista. Es un **hallazgo de seguridad independiente de la decisión**: va a una issue propia de construcción: **#364**. La recomendación es que el API deje de aceptar ese campo del cliente hasta que el dueño decida quién postula.

**Lo que decide el dueño:** quién postula (la estudiante con cuenta propia o la universidad en su nombre); si existe el rol de estudiante; para los grupos 3 y 4, en qué sprint.

## No medido en este concilio

- Las cifras de producción: necesidades, desafíos y capacidades de la Secretaría; sus sesiones vivas; la identidad de sus cinco personas; las invitaciones de hoy. Que no exista una organización GORE.
- Si `person` lleva RLS en el `SELECT` de `postular`.
- Si F1 exige las cuatro piezas de la firma tal como lo dice bi.
