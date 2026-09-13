# Seis requisitos que parecían míos y no lo son

**08-09-2026.** Este archivo existe porque una afirmación previa era falsa y hay
que decir cuál: se dijo que **20 de las 92 declaraciones pendientes se podían
cerrar «sin pedirle nada al dueño»**. Se tomaron seis de esas veinte, se mapeó
cada una contra el código, y luego un segundo pase intentó **refutar** cada
mapa. Refutó los seis.

Ninguno de los seis se puede cerrar sin una decisión que sólo tú puedes tomar.
Lo que sigue son esas decisiones, con lo que cuesta equivocarse en cada una.

## Cómo leer esto, y qué NO te puedes creer de aquí

El pase escéptico verificó archivo por archivo y por eso sus **decisiones** son
fiables. Pero el pase de mapeo, en un caso, **presentó evidencia de ejecución
falsa**: afirmó «ejecuté la suite, 28/28 en verde» sobre un archivo que corre
bajo una configuración cuyo propio encabezado dice «no abre PostgreSQL ni
levanta NestJS». El arnés real falla con `ECONNREFUSED 127.0.0.1:55432`, porque
`apps/api/.env` apunta a ese puerto y el contenedor de la puerta vive en el
55433.

Conclusión operativa: **los planes de implementación de este archivo hay que
re-verificarlos ejecutando antes de escribir una línea.** Las decisiones, no.

---

## VT-NFR-PERF-007 · Paginar y filtrar colecciones grandes

**Tres decisiones. Las dos primeras bloquean.**

1. **Qué colección es «potencialmente grande».** No se puede medir desde el
   repositorio: depende del volumen esperado. `/projects` no está acotado por
   nada; `/meetings/:id/participants` lo acota la reunión; `capability_taxonomy`
   quizá nunca pase de 200 filas. Entrega una lista, o una regla mecánica —por
   ejemplo, «pagina toda colección que no esté acotada por su padre»—. Sin eso,
   «cerrado» significa lo que decida quien implemente.

2. **Qué forma de paginación queda.** Hoy conviven **dos incompatibles** en el
   mismo API: cabeceras `X-Total-Count`/`X-Limit`/`X-Offset` en
   `needs.controller.ts:270-272`, y envoltorio `{data, meta:{total,page,limit}}`
   en `modules/admin/admin.service.ts:107-110`. Una usa `limit`+`offset`, la
   otra `page`+`limit`.

   **Y el contrato congelado no declara ninguna de las dos** —comprobado
   directamente: cero coincidencias de `X-Total-Count`, `name: limit` y
   `name: offset` en `specs/001-vs01/contracts/openapi.yaml`—. O sea que la API
   ya devuelve hoy cabeceras que su contrato no describe. Escribir una en el
   contrato es apartarse de una decisión congelada y exige CR-VT.

   *Coste de elegir mal:* se rehace el cliente web y las cabeceras de doce
   endpoints. *Coste de no decidir:* nace una tercera variante.

   ### Y ahora, medido: qué cuesta NO decidir (12-09-2026)

   Hasta hoy esta decisión no tenía un solo número. Se midió en una base de
   laboratorio aparte, construida desde cero con las 47 migraciones y sembrada
   con **50.000 convenios y 50.000 necesidades de UNA organización**, más 500
   organizaciones para que la tabla no fuese de un solo inquilino.

   Se comparó la consulta REAL de convenios —`SELECT * FROM agreement ORDER BY
   COALESCE(valid_until,'9999-12-31'), title`, sin `LIMIT`— contra la de
   necesidades, que sí pagina:

   | | tiempo | ordenación | lo que viaja |
   |---|---|---|---|
   | convenios, sin paginar (50.000) | **277 ms** | **externa, a DISCO** (6,7 MB) | **22 MB** |
   | necesidades, `LIMIT 100` (de 50.000) | 58 ms | top-N en memoria (50 kB) | 42 kB |
   | convenios, `LIMIT 5000` | 101 ms | top-N en memoria (1,8 MB) | ~2 MB |

   Tres cosas que ese cuadro dice y que no se veían discutiendo:

   · **22 MB en una respuesta.** No es lentitud: es una pantalla que no carga.
   · **La ordenación se va a disco.** El `ORDER BY` va sobre un `COALESCE`, que
     ningún índice puede servir, así que a partir de cierto tamaño Postgres
     ordena en disco. Poner índices NO lo arregla; sólo paginar lo arregla.
   · **Con `LIMIT` basta.** Bajar de 50.000 a 5.000 filas ya deja la ordenación
     en memoria. La forma exacta importa menos que el hecho de acotar.

   **Dónde aprieta primero**, por número de consultas de listado sin acotar:
   `projects` (20), `training` (16 con 2 topes), `meetings` (13),
   `internships` (12), `matching` (12 con 5 topes), `capabilities` (5),
   `knowledge` (4), `agreements` (2), `funding` (2). **Paginan 4 de 27
   controladores.**

   Y el orden de magnitud para calibrar la urgencia: la tabla de dominio más
   grande en la base de desarrollo tiene **324 filas**. O sea que esto no está
   roto hoy — está sin medir para mañana, y ahora ya no.

3. **Si `/organizations` pagina** (difiere si quieres). Corta en 50 en duro y
   **no está bajo RLS a propósito** (ADR-045, plano de identidad global). O
   pagina, o se declara que es un selector con buscador y no un listado — pero
   entonces la excepción se escribe en el trinquete, no en un comentario.
   Ojo: publicar el total ahí revela la cardinalidad del ecosistema entero a
   cualquiera con sesión, que es justo lo que el corte mudo esconde hoy. Eso es
   privacidad, no implementación.

---

## VT-PRIV-PORT-001 · Portabilidad de los datos del cliente

**Cuatro decisiones sobre QUÉ ENTRA en el paquete.** Sin ellas, cualquier lista
de tablas está inventada.

1. **¿Viajan las personas?** `person.full_name` y `authentication_identity.email`
   son CL-2 en `data/privacidad.md:11-14`, y la exportación actual descarta
   `created_by` a propósito por minimización. **Sin personas el paquete es un
   catálogo, no portabilidad; con personas, exporta datos personales de terceros
   por una ruta con permiso de organización.**

2. **¿Viajan las filas compartidas con otra organización?**
   `project_organization`, `agreement_organization`, `match_candidate` nombran a
   la contraparte. `data/privacidad.md:26` dice «jamás datos de otras
   organizaciones», y esas filas son de dos.

3. **¿Entran la bitácora y los bytes de los archivos?** `audit_event` es prueba
   de trazabilidad para el cliente y telemetría interna a la vez. Y con los
   documentos el paquete deja de ser un JSON y pasa a ser un zip.

4. **¿Aplica el tope de 5000 filas?** Un tope sobre una exportación de
   portabilidad significa que el cliente no puede llevarse todo de una vez, que
   es lo contrario de lo que pide el derecho. Si no aplica, decide qué lo
   sustituye: paginación por tabla o generación asíncrona.

Las decisiones 1 y 3 son la misma conversación que `VT-PRIV-RET-001`, que sigue
abierta.

---

## VT-M05-RF-012 · Relacionar proyecto con indicadores

**Tres decisiones, y la primera manda.**

1. **¿La medición de un proyecto es un grano propio, o una etiqueta sobre una
   medición de organización?** De esto depende si `agregar()` las mezcla y si el
   número de una organización pasa a ser la suma de sus proyectos.
   *Coste de elegir mal:* no da error — da un tablero que **dobla la cifra**, que
   es el defecto que la migración 0032 ya tuvo que arreglar una vez.

2. **Qué indicadores se miden por proyecto.** Las 9 definiciones del catálogo son
   2 de plataforma y 7 de organización. La clave foránea compuesta exige que la
   medición tenga el nivel de su definición: **sin al menos una definición de
   nivel «proyecto», el requisito queda cerrado sobre una tabla vacía.** Y el
   catálogo son PROPUESTAS sin firmar, y la firma es tuya.

3. **Quién registra un indicador de proyecto:** la política `indicator.record` de
   la organización, o sólo el responsable del proyecto. El esquema soporta las
   dos y la fuente congelada no dice cuál.

---

## VT-M01-RF-007 · Invitaciones de membresía

**Cuatro decisiones. La primera decide el tamaño de todo.**

1. **¿Qué es «invitar»?**
   **(a)** el administrador da el alta directamente con fecha de término —lo que
   ya hace, más un campo—, o **(b)** una invitación con estado pendiente que la
   persona ACEPTA.
   Si es (b): el CHECK de `membership` sólo admite `active|suspended|revoked`, así
   que hace falta **migración nueva 0049** (tabla con token y vencimiento) + **3
   rutas nuevas**, lo que sube `DISTANCIA_MAXIMA` de 118 a 121, **+ envío de
   correo, que hoy no existe en el repositorio**.
   `collaboration_invitation` NO sirve: su clave foránea a `match_candidate` es
   obligatoria.

2. **Al vencer la vigencia, ¿la fila pasa a `revoked`** —hace falta un proceso o
   un disparador, hoy no hay ninguno— **o basta con que deje de dar contexto?**
   Hoy es lo segundo por omisión, y en el listado se lee «activa» una membresía
   que ya no abre nada.

3. **¿Se puede renovar una vigencia, o hay que revocar y volver a crear?**
   Renovar exige ruta propia y sube el trinquete a 119.

4. **¿La vigencia es opcional u obligatoria para algún rol?** Si es obligatoria
   para alguno, es un CHECK en base y por tanto migración.

---

## VT-NFR-COST-001 · Alertas de gasto de IA

**Cuatro decisiones. La primera decide el esfuerzo.**

1. **¿El umbral va en TOKENS o en DINERO?** Dinero **no existe** en el
   repositorio: ninguna columna de precio en las 42 migraciones, y dos sitios se
   niegan a convertir a propósito, con el argumento de que un precio guardado hoy
   miente mañana. En dinero hace falta una tabla de precios por proveedor×modelo
   con vigencia —migración— y una fuente de precios que nadie tiene. **En tokens
   cuesta cero migraciones.**

2. **El número y la ventana.** Cuántos tokens, por qué periodo, y por
   organización o también por agente. No hay cifra en ANX-01 ni en ANX-08.
   Sin número, el código queda en `sin_umbral` para siempre: honesto, pero no
   cierra el requisito.

3. **¿La alerta avisa o CORTA?** El interruptor para cortar **ya está
   construido** —global y por agente—; falta decidir si superar el umbral lo
   acciona. *Coste:* cortar deja sin asistencia a quien estaba trabajando; no
   cortar deja el gasto corriendo con el aviso mirando.

4. **A quién se avisa y por qué canal.** Hoy no hay ninguno. Si aceptas «aviso en
   la pantalla que ya existe», es pequeño. Si exiges correo, hay que elegir
   proveedor, meter un secreto y montar el envío — y entonces ya no es este
   requisito solo.

---

## VT-UX-FRM-001 · Divulgación progresiva en formularios largos

**Una decisión, y no es cosmética.**

**Cuáles de las 9 secciones de la ficha de proyecto arrancan abiertas, y si esa
elección es fija o se recuerda por persona.**

Dos motivos medidos: colapsar «Estado» esconde si el proyecto está cerrado y su
nota de cierre, que es la respuesta a «qué pasa con este proyecto». Y el propio
sistema de diseño ya sentó el precedente contrario para la densidad —«se
recuerda por usuario y no por dispositivo»—; aplicarlo aquí obliga a una
preferencia PERSISTIDA que hoy no existe por ninguna vía, y eso sí trae
migración y ruta nueva.

Además, el conjunto por omisión depende del rol: lo que necesita ver primero un
gestor regional no es lo que necesita una organización que postula.

Lo que **no** hace falta decidir: si la ficha cuenta como formulario complejo. La
propia línea base ya la nombra como uno de los dos formularios largos.

---

## Y una cosa que no es una decisión: una puerta que se pone roja sola

Cerrar cualquiera de estos requisitos significa **citar su identificador en el
código**. Pero `check-trazabilidad.mjs` sale con exit 1 si un requisito está
citado **y** declarado a la vez —«la declaración caducó: bórrala»—. O sea que el
mismo commit que cierra el requisito tiene que **borrar su entrada** de
`scripts/trazabilidad-declarada.mjs`. Si no, la puerta se pone roja; y si no se
cita, el requisito sigue contando como no cerrado.

Es correcto que sea así, pero no está escrito en ninguna parte y muerde al
primer intento.

---
---

# Los otros catorce: la muestra completa

**Ampliado el 08-09-2026, más tarde.** Arriba se examinaron seis de los veinte
del grupo. Faltaban catorce, y decir «ninguno es cerrable» a partir de seis era
extrapolar. Se sometieron los catorce al mismo interrogatorio.

**Ninguno se cierra sin ti tampoco. Veinte de veinte.** Ya no es una
extrapolación: es la muestra entera.

Y hay un patrón que conviene ver, porque explica por qué no es mala suerte: **el
texto congelado delega la respuesta y el criterio de aceptación no existe.** Los
requisitos dicen «cuando corresponda», «lo requiera», «potencialmente grandes»,
«componentes críticos». Su columna de aceptación remite a `CA-NFR-01..20`,
`CA-FUN-01..15`, `CA-BPM-01..20` — y **esos criterios no están definidos en
ninguna parte del paquete entregado**. Cerrar cualquiera de ellos es escribir el
criterio que falta, y eso no lo firma quien implementa.

## Lo que hay que decidir, uno por uno

| Requisito | La decisión, en una línea | Esfuerzo |
|---|---|---|
| `VT-NFR-PERF-006` | Qué operación es «larga». Sin número no hay sujeto. Y si la IA pasa a asíncrona, quien la pidió deja de esperar y hay que avisarle — y no hay notificaciones. | pequeño |
| `VT-NFR-MAIN-002` | Qué es un «componente crítico» y qué tiene que traer para contar como documentado. Además: la guía es para un tercero externo, y eso no lleva lo mismo que una interna. | medio |
| `VT-NFR-I18N-001` | De dónde sale el idioma (persona, organización, sesión, cabecera), si la zona horaria pasa a ser por usuario —el código decidió lo contrario con motivo escrito: un convenio vence a medianoche de Chile—, y qué catálogos se traducen. | medio |
| `VT-NFR-EFF-001` | Si «evitar consumo innecesario» se cumple PREVINIENDO (nada se llama sin que alguien lo pida, que es lo que hay) o exige LIMITAR con un techo que corte. | pequeño |
| `VT-AI-GOV-001` | Si las sugerencias de IA deben apuntar al fragmento del que derivan. Ojo: el motivo escrito hoy dice que no, y **ANX-09 lista `grounding` entre las evaluaciones mínimas** — el repositorio contradice a la fuente congelada. | medio |
| `VT-INT-STO-001` (P0) | Qué es una versión de documento, y qué se cifra. Las dos las nombra el propio código como tuyas: «el versionado es una decisión FUTURA del dueño, no un poder implícito». | grande |
| `VT-INT-RES-001` | Qué llamadas se reintentan. No se deduce: el canje de código de Auth0 **no** es idempotente —reintentarlo devuelve `invalid_grant`—, y reintentar Gemini cuesta dinero por intento. | pequeño |
| `VT-UX-FRM-003` | Qué datos cuentan como «ya conocidos». Y en concreto: si una capacidad puede seguir declarando una unidad NO registrada (texto libre) o sólo las de la tabla. | pequeño |
| `VT-BPM-005` | Si «configurable» es por plataforma o por organización. Si es por organización: **¿puede un cliente bajar su propio umbral small-N?** Eso es autorizarle a bajar su piso de privacidad. | grande |
| `VT-DAT-006` | Si «preparado para i18n» significa «el modelo no lo bloquea» (ya cumplido, coste cero) o «las costuras existen» (columna de idioma, tabla de traducciones, y romper el contrato congelado). | medio |
| `VT-DAT-010` | Qué información exige versión. Rama estrecha: un listado. Rama ancha: poder reconstruir **qué decía un objeto cuando se decidió sobre él** — hoy imposible, editar sobreescribe y la bitácora tiene prohibido el texto libre. | medio |
| `VT-IAM-RF-005` (P0) | Qué son «atributos» en este producto: del sujeto, del objeto o del entorno, sobre qué objetos, y qué manda frente al rol. Cualquier atributo que elija yo ES la decisión disfrazada. | grande |
| `VT-CORE-RF-004` | Lo mismo que BPM-005 visto desde el otro lado, y arrastra al mismo umbral small-N, que sigue `[VACÍO]` y asignado a Privacidad+Datos+Producto. | grande |
| `VT-M10-RF-005` | **Qué es un «perfil».** El código tiene tres roles; el requisito habla de cuatro interlocutores (GORE, rector, Secretaría Técnica, empresa) que **no mapean**: GORE no tiene rol ni organización. Elegir «perfil = rol» decide en silencio que GORE no tiene tablero. | pequeño |

## Tres cosas que salieron de mirar, y no son decisiones

1. **El repositorio contradice a la fuente congelada en `VT-AI-GOV-001`.** El
   motivo declarado dice que la estructuración de necesidades no requiere
   *grounding*; ANX-09 lo lista entre las evaluaciones mínimas de ese agente.
   Una de las dos está mal y no es una preferencia.

2. **Diferir no es gratis.** Varios de estos son «Mandatory V1.0» y su columna
   de control dice que **cualquier diferimiento requiere control de cambio**.
   Decidir «hoy no» también es una firma tuya, no una omisión.

3. **`VT-DAT-010` esconde algo más grande de lo que parece.** Si «versionar»
   significa poder reconstruir qué decía una necesidad cuando alguien decidió
   sobre ella, hoy es **imposible**: editar sobreescribe el texto, y la bitácora
   no puede guardarlo ni queriendo porque la migración 0040 se lo prohíbe en el
   motor. Para un sistema de trazabilidad de fondos públicos, esa pregunta no es
   menor.
