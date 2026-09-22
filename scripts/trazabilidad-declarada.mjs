/**
 * Los requisitos de la línea base que HOY no están citados en el código,
 * cada uno con el motivo MEDIDO de por qué no lo está.
 *
 * **Para qué sirve un archivo así.** Sin él, «este requisito no aparece» y «este
 * requisito no está hecho» son la misma frase, y no lo son: el 06-09-2026,
 * `VT-M05-RF-011` figuraba como no citado y estaba hecho —la postulación ya
 * podía colgar de un proyecto—; sólo que el comentario decía «RF-011 de M05» y
 * ningún barrido encuentra eso. Declarar obliga a ir a mirar antes de escribir
 * el motivo, que es justo el trabajo que un informe con una casilla vacía se
 * ahorra.
 *
 * **La lista sólo puede encoger.** `check-trazabilidad.mjs` se pone rojo por los
 * dos lados: si un requisito no está ni citado ni declarado, y también si uno
 * declarado aparece citado —entonces la declaración sobra y hay que borrarla—.
 * Cero declaraciones es el final del proyecto, medido y no opinado.
 *
 * `estado` sólo para leer de un vistazo. Lo que manda es el motivo.
 */
export const SIN_CITAR = [
  /*
   * ─── No funcionales (familia NFR) ────────────────────────────────────────
   *
   * Media familia son NÚMEROS DE SERVICIO —disponibilidad mensual, percentiles
   * de latencia, RPO, RTO— y un número de servicio no se cumple escribiendo
   * código: se cumple midiéndolo sobre algo desplegado, durante un tiempo. Hay
   * despliegue (WEB en Vercel, API en Railway), pero ninguno de estos números
   * se ha MEDIDO sobre él: medirlos exige acceso autenticado a producción —la
   * cookie que no tenemos, #67— y una ventana de tiempo. Declararlos «hechos»
   * porque exista el despliegue sería inventar la cifra más fácil de inventar
   * que existe.
   *
   * Lo que sí se puede decir hoy es qué hace falta para medir cada uno, y está
   * escrito en cada motivo.
   */
  {
    id: "VT-NFR-AVL-001",
    estado: "no medible sin despliegue",
    motivo:
      "«Disponibilidad mensual >= 99,5%». Es una medida sobre un mes de operación real. No hay operación.",
  },
  {
    id: "VT-NFR-PERF-001",
    estado: "MEDIDO, y por debajo; falta la carga de verdad",
    motivo:
      "«Lecturas p95 <= 2 s bajo carga baseline». El instrumento YA EXISTE desde el " +
      "21-09-2026 --`scripts/medir-latencias.mjs`, con la aritmética probada aparte en " +
      "`scripts/percentiles.mjs`-- y la primera medición real da **p95 76 ms** contra un " +
      "umbral de 2000, con 60 muestras. " +
      "LO QUE SIGUE SIN SABERSE, y es la razón de que esto no se borre: la medición fue " +
      "con SEIS peticiones concurrentes sobre el corpus de desarrollo --cinco " +
      "organizaciones--. Eso no es «carga baseline» en ningún sentido serio; es una " +
      "persona usando el producto. Un p95 de 76 ms ahí promete que sin volumen no es " +
      "lento, que es lo mínimo y hasta hoy ni eso estaba medido. Cerrarlo pide correr el " +
      "mismo guion contra un corpus del tamaño que el requisito supone.",
  },
  {
    id: "VT-NFR-PERF-002",
    estado: "MEDIDO, y por debajo; falta la carga de verdad",
    motivo:
      "«Escrituras p95 <= 2,5 s». Medido el 21-09-2026 con `scripts/medir-latencias.mjs`: " +
      "**p95 47 ms** contra 2500, con 60 muestras. Mismas dos salvedades que PERF-001 --seis " +
      "concurrentes, corpus de desarrollo-- y una propia: medir escrituras CREA FILAS, así " +
      "que el guion se niega a hacerlo contra producción y exige `--escribir-de-verdad` " +
      "incluso en local. Medir cuánto tarda el producto ensuciando la base del cliente no " +
      "es medir: es cobrarle la medición.",
  },
  {
    id: "VT-NFR-PERF-003",
    estado: "MEDIDO, y por debajo; falta la carga de verdad",
    motivo:
      "«Busqueda estructurada p95 <= 3 s». Medido el 21-09-2026: **p95 40 ms** contra 3000, " +
      "con 60 muestras. Aquí la salvedad del corpus MUERDE MÁS que en las otras tres: el " +
      "motivo anterior ya avisaba de que el percentil depende del tamaño de la colección, y " +
      "buscar sobre cinco organizaciones es rápido por construcción, no por mérito del " +
      "índice GIN. Este número dice que la consulta no es absurda; no dice nada de cómo se " +
      "comporta con volumen.",
  },
  {
    id: "VT-NFR-PERF-004",
    estado: "no aplica todavia",
    motivo:
      "«Busqueda semantica, primeros resultados utiles <= 5 s p95». No hay busqueda semantica: misma ausencia que VT-M02-RF-004 y VT-AI-RAG-001.",
  },
  {
    id: "VT-NFR-PERF-005",
    estado: "MEDIDO, y por debajo; falta la carga de verdad",
    motivo:
      "«Dashboard estandar p95 <= 5 s». Medido el 21-09-2026 sobre `/indicators/snapshot`: " +
      "**p95 75 ms** contra 5000, con 60 muestras. Mismas salvedades. Y una lección del " +
      "propio instrumento: la primera corrida apuntaba a una ruta que no existe, el API " +
      "devolvió 404 sesenta veces, y el guion NO lo reportó como rapidísimo --dijo NO " +
      "MEDIDO--. Un 404 tarda dos milisegundos: contarlo como muestra habría cerrado este " +
      "requisito midiendo la velocidad a la que el producto dice que no.",
  },
  {
    id: "VT-NFR-PERF-006",
    estado: "no está",
    motivo:
      "«Evaluar procesamiento asincrono para operaciones largas». No hay ninguna operacion asincrona: todo es peticion-respuesta. La unica candidata seria la IA, y hoy responde dentro de la peticion.",
  },
  {
    id: "VT-NFR-PERF-007",
    estado: "a medias",
    motivo:
      "«Paginar y filtrar colecciones potencialmente grandes». El directorio de organizaciones corta en 50 y LO DICE en la pantalla —una lista truncada en silencio hace creer que el ecosistema tiene 50—. Las demas colecciones no paginan; hoy no duele porque el corpus es pequeno.",
  },
  {
    id: "VT-NFR-AI-001",
    estado: "no medido",
    motivo:
      "«Interacciones IA simples, senal o primer resultado util en 5-8 s». Con el adaptador mock la respuesta es inmediata y no mide nada; con un proveedor real no se ha cronometrado.",
  },
  {
    id: "VT-NFR-CAP-001",
    estado: "no está",
    motivo:
      "«Probar al menos 5x del peak esperado». No hay prueba de capacidad, y antes falta decidir cual es el peak esperado, que es dato de negocio.",
  },
  {
    id: "VT-NFR-DR-001",
    estado: "no es codigo de esta aplicacion (P0)",
    motivo:
      "«RPO <= 15 min». Es una propiedad del alojamiento de la base y su politica de copias. Pareja de VT-SEC-BACK-001.",
  },
  {
    id: "VT-NFR-DR-002",
    estado: "no es codigo de esta aplicacion (P0)",
    motivo:
      "«RTO <= 4 h». Es un compromiso de operacion y solo se sabe cumplido ensayando la restauracion; ver VT-TST-DR-001.",
  },
  {
    id: "VT-NFR-DR-003",
    estado: "no es codigo de esta aplicacion (P0)",
    motivo:
      "«Backups automaticos acordes al RPO». La misma que VT-SEC-BACK-001, contada desde el objetivo de recuperacion.",
  },
  {
    id: "VT-NFR-OBS-003",
    estado: "no está",
    motivo:
      "«Alertas automaticas accionables». No hay alertas de ningun tipo; sin despliegue tampoco hay a quien avisar ni de que.",
  },
  {
    id: "VT-NFR-MAIN-002",
    estado: "a medias",
    motivo:
      "«Documentar componentes criticos para mantenimiento por terceros». La practica del repositorio es que cada control explica POR QUE existe en el archivo donde vive, y eso es mas util que un documento aparte. Lo que no hay es una guia de entrada para quien llega, ni nada que impida que un control nuevo se escriba sin su porque.",
  },
  {
    id: "VT-NFR-MAIN-003",
    estado: "es proceso, y hoy no hay produccion",
    motivo:
      "«Someter codigo de alto riesgo a revision humana antes de produccion». La revision humana no la puede imponer el repositorio; lo que si impone es que nada llega sin pasar la puerta. Y produccion no hay.",
  },
  {
    id: "VT-NFR-DEP-001",
    estado: "a medias",
    motivo:
      "«Despliegues repetibles, trazables y suficientemente automatizados». Repetible SI lo es la construccion: la base se levanta desde cero con migraciones numeradas en cada corrida de la puerta, y el workflow ya esta donde GitHub lo lee. Lo que no existe es el despliegue en si.",
  },
  {
    id: "VT-NFR-I18N-001",
    estado: "no está",
    motivo:
      "«Preparar arquitectura para formatos, zonas horarias, monedas y localizacion futura». Medido: ni columna de idioma ni tabla de traducciones en las 61 tablas, los catalogos son literales en espanol dentro de los CHECK, y las fechas se manejan como `date` sin zona. Misma ausencia que VT-DAT-006. Y hoy mismo una prueba fallo por mezclar hora local con formato UTC, que es la clase de defecto que esto previene.",
  },
  {
    id: "VT-NFR-EFF-001",
    estado: "a medias",
    motivo:
      "«Evitar consumo innecesario de recursos y tokens IA». Lo que si esta: la IA solo se invoca a peticion, el adaptador por defecto es el mock, hay kill switch, y cada llamada registra sus tokens. Lo que no hay es tope de gasto ni nada que corte al superarlo.",
  },
  {
    id: "VT-NFR-COST-001",
    estado: "no está",
    motivo:
      "«Alertas de gasto y consumo tecnologico». El consumo se registra por cliente, agente y modelo —VT-AI-COST-001— pero nadie lo vigila ni avisa. El dato esta; la alerta no.",
  },
  {
    id: "VT-NFR-SUP-001",
    estado: "parado en una decision",
    motivo:
      "«Diagnostico de soporte sin acceso indiscriminado a contenido confidencial». Es el act-as, parado en CR-VT-0001. Y el requisito dice exactamente lo que hace falta decidir: que puede ver soporte y que no.",
  },
  {
    id: "VT-NFR-TEST-001",
    estado: "no está",
    motivo:
      "«Load testing sobre recorridos criticos antes de produccion». Hay una prueba de 50 peticiones en paralelo dentro de la suite, que es humo comparado con carga real. Falta ademas el numero de VT-NFR-CAP-001 para saber contra que probar.",
  },

  /*
   * ─── Inteligencia artificial (familia AI) ────────────────────────────────
   *
   * Media familia habla de RETRIEVAL —índices semánticos, autorización antes de
   * recuperar, inyección de prompt en contenido recuperado— y aquí NO HAY
   * retrieval: el adaptador manda el texto de la necesidad del propio tenant y
   * nada más. Poner controles sobre una recuperación que no existe sería teatro;
   * lo que hay que dejar escrito es qué exigirá cada uno el día que exista, y
   * está escrito.
   */
  {
    id: "VT-AI-DAT-002",
    estado: "no aplica todavía (P0)",
    motivo:
      "«La recuperación de información para IA debe respetar ámbitos y permisos». No hay recuperación: lo único que cruza es el texto de la necesidad del tenant que pregunta. Misma causa que VT-SEC-AI-002, y se cierran juntas.",
  },
  {
    id: "VT-AI-SEC-002",
    estado: "no aplica todavía (P0)",
    motivo:
      "«Aplicar autorización antes o durante retrieval». Lo mismo: sin índice no hay recuperación que autorizar. Cuando lo haya, el filtro va DELANTE, no después.",
  },
  {
    id: "VT-AI-RAG-001",
    estado: "no está (P0)",
    motivo:
      "«Los índices semánticos deben respetar scopes, visibilidad y permisos». No hay índices semánticos: cero extensiones de vectores en las 34 migraciones. Es la misma ausencia que VT-M02-RF-004, y su decisión previa es de infraestructura.",
  },
  {
    id: "VT-AI-ARCH-002",
    estado: "necesita algo de fuera",
    motivo:
      "«Fallback controlado entre modelos o hacia modo degradado». El modo degradado SÍ está -si la IA cae, se sigue guardando: VT-BPM-003-. El fallback entre modelos no, y necesita un segundo proveedor real: caer al mock en silencio devolvería texto plausible presentado como salida de un modelo. Misma causa que VT-M12-RF-009.",
  },
  {
    id: "VT-AI-11-001",
    estado: "no existe ese agente (P0)",
    motivo:
      "«El Copiloto de Secretaría Técnica sólo usa información autorizada para esa función». No hay copiloto de Secretaría Técnica: el catálogo de agentes de ANX-09 lo contempla y la tabla no lo trae habilitado. Y tropieza además con la decisión 4-bis: hoy la Secretaría Técnica no ve lo de otra organización ni para leerlo.",
  },
  {
    id: "VT-AI-TOOL-001",
    estado: "no aplica todavía (P0)",
    motivo:
      "«Cada agente dispone sólo de las herramientas necesarias para su función». Los agentes NO tienen herramientas: no hay tool calling en ninguna parte, la interacción es una llamada de texto a texto. El mínimo privilegio de herramientas no tiene sujeto todavía; el de datos sí, y está en el contexto mínimo.",
  },
  {
    id: "VT-AI-GOV-001",
    estado: "a medias",
    motivo:
      "«Mantener vínculo suficiente entre afirmaciones y fuentes cuando el caso requiera grounding». Donde el caso lo requiere -fomento- sí está: la recomendación conserva la convocatoria y su fecha de verificación. En la estructuración de necesidades no, porque la sugerencia deriva del propio texto de la necesidad y no de fuentes externas.",
  },
  {
    id: "VT-AI-GOV-004",
    estado: "a medias",
    motivo:
      "«Feature flags por agente, módulo o institución». Por AGENTE sí: ai_agent.enabled apaga uno solo en caliente. Por institución no: la configuración de IA -proveedor, kill switch global- son variables de entorno iguales para todos los tenants. Misma raíz que VT-CORE-RF-004.",
  },
  {
    id: "VT-AI-GOV-005",
    estado: "es proceso (P0)",
    motivo:
      "«Impedir cambios críticos de agentes directamente a producción sin pruebas y aprobación». La puerta impide liberar con algo roto, y el catálogo de agentes está bajo migración, así que cambiarlo deja rastro. Lo que falta es el otro lado del proceso: GitHub Actions corre pero está bloqueado por facturación (#94), así que la puerta no se ejecuta en cada cambio de forma automática — hoy la corre una persona a mano.",
  },
  {
    id: "VT-AI-EVAL-001",
    estado: "necesita algo de fuera (P0)",
    motivo:
      "«Evaluar agentes de impacto relevante antes de producción». Evaluar exige un conjunto dorado del cliente -un fixture propio no es oráculo- y eso es VT-M12-RF-008. Sin él, cualquier evaluación mediría lo que nosotros creemos que debería salir.",
  },
  {
    id: "VT-AI-EVAL-002",
    estado: "necesita algo de fuera",
    motivo:
      "«Reevaluar cambios relevantes de modelo antes de configuración general». Depende de lo mismo que VT-AI-EVAL-001: sin conjunto dorado no hay contra qué reevaluar. Lo que sí está listo es el registro: `ai_interaction` guarda proveedor, modelo y versión de prompt, así que el antes y el después se pueden comparar el día que haya con qué.",
  },

  /*
   * ─── Integraciones (familia INT) ─────────────────────────────────────────
   *
   * El producto tiene HOY una sola integración externa —el proveedor de IA— y
   * la autenticación delegada. Casi toda esta familia habla de integraciones que
   * todavía no existen: importaciones, conectores académicos, APIs para
   * terceros. Declararlas «hechas» sería absurdo y declararlas «rotas» también:
   * lo que hay que decir es que no tienen sujeto todavía, y qué exigirá cada una
   * el día que lo tengan.
   */
  {
    id: "VT-INT-ARCH-002",
    estado: "no aplica todavía",
    motivo:
      "«Enfoque API-first cuando resulte razonable». Hay una API y la consume el propio front, pero API-first se refiere a diseñar el contrato antes que el consumidor, y el contrato congelado de VS-01 declara 16 rutas mientras se sirven 137: la práctica fue la contraria.",
  },
  {
    id: "VT-INT-ARCH-003",
    estado: "a medias (P0)",
    motivo:
      "«Clasificar integraciones por prioridad y evitar que todas sean obligatorias en V1.0». La parte que el código sí demuestra: la integración de IA NO es obligatoria —el adaptador por defecto es el mock y hay kill switch—. La clasificación por prioridad vive en ANX-10, no aquí.",
  },
  {
    id: "VT-INT-ARCH-005",
    estado: "no aplica todavía",
    motivo:
      "«Resolver diferencias de endpoints, mappings o frecuencia mediante configuración». Con una sola integración no hay diferencias que resolver. Lo que sí está: el proveedor de IA se elige por configuración y no por código.",
  },
  {
    id: "VT-INT-MSG-001",
    estado: "no aplica todavía",
    motivo:
      "«El correo electrónico no constituye el único registro de una acción crítica». El producto no manda correos, así que ninguna acción vive sólo ahí. Toda acción crítica deja evento en la bitácora, que es lo que el requisito quiere garantizar.",
  },
  {
    id: "VT-INT-ACA-001",
    estado: "no está",
    motivo:
      "«Modelo académico canónico desacoplado de proveedores». No hay integración académica ni modelo académico: las prácticas y la formación se registran a mano.",
  },
  /*
   * VT-INT-IMP-001 estaba aquí hasta el 19-09-2026, y su motivo decía «no hay
   * importaciones de ningún tipo; cuando las haya, las cuatro condiciones van con
   * ellas». Las hay --`POST /admin/organizations/import`-- y van las cuatro:
   * validar antes de insertar, previsualizar con el ensayo por defecto, reportar
   * cada error con su número de fila, y exigir confirmación explícita.
   *
   * La declaración se borra porque el requisito ya se cita en el código. El propio
   * `check-trazabilidad.mjs` se pondría rojo si se dejara: una declaración de algo
   * que sí aparece es una mentira que envejece sola.
   */
  {
    id: "VT-INT-STO-001",
    estado: "a medias (P0)",
    motivo:
      "«Abstraer almacenamiento de archivos con controles de permisos, cifrado y " +
      "versiones». Medido: los archivos viven en la base como `bytea` en `file_asset`, " +
      "con `organization_id` y RLS. " +
      "PERMISOS: están, y son la parte fuerte. " +
      "VERSIONES: **el motivo anterior decía que tampoco, y era falso**. La 0017 decidió " +
      "que `file_asset` fuera APPEND-ONLY --el rol de ejecución sólo tiene INSERT y " +
      "SELECT-- así que cada carga se conserva y el orden por fecha ES el historial; un " +
      "número de versión que nadie sabe rellenar produce una columna llena de unos. Lo " +
      "que sí faltaba era que alguien lo COMPROBARA: el modelo entero descansaba en un " +
      "GRANT que ninguna suite miraba, y un `GRANT UPDATE` en una migración futura lo " +
      "habría vuelto reescribible sin que nada se pusiera rojo. Desde el 21-09-2026 lo " +
      "ataca `db/tests/archivos-append-only.sql`, por los dos lados. " +
      "LO QUE SIGUE SIN ESTAR, y es lo que mantiene esto declarado: ABSTRACCIÓN --es " +
      "PostgreSQL directo, sin adaptador, y `bytea` no aguanta volumen-- y CIFRADO, que " +
      "además exige decidir dónde vive la clave.",
  },
  {
    id: "VT-INT-API-001",
    estado: "no aplica todavía",
    motivo:
      "«Versionar contratos de APIs externas». No hay API expuesta a terceros. La interna lleva prefijo `/api/v1`, que es el gesto correcto para cuando la haya.",
  },
  {
    id: "VT-INT-RES-001",
    estado: "no está",
    motivo:
      "«Retries controlados, limitados e idempotentes». No hay reintentos en ninguna llamada externa: si el proveedor de IA falla, se degrada y se sigue (VT-BPM-003). Es una decisión defendible y no está escrita como tal en ninguna parte.",
  },
  {
    id: "VT-INT-SEC-002",
    estado: "no aplica todavía (P0)",
    motivo:
      "«Las APIs externas aplican el mismo modelo de autorización que la UI». No hay APIs externas. Lo que sí es cierto y conviene dejar dicho: el guard y RLS no distinguen quién llama —la UI no tiene ningún atajo—, así que el día que se abra una API a terceros el modelo ya es el mismo.",
  },

  /* ─── Estrategia de pruebas (familia TST) ──────────────────────────────── */
  {
    id: "VT-TST-PR-001",
    estado: "no está, y el propio paquete congelado lo explica",
    motivo:
      "«Incorporar QA y criterios de aceptación desde la definición del requisito». Es " +
      "justo lo que NO ocurrió: 129 de los 367 requisitos comparten el texto " +
      "«CA-FUN-01..15 + CA de módulo / Gate 5» en su columna de aceptación, y esos CA-FUN " +
      "no están definidos en ninguna parte del paquete entregado. Sólo los 26 requisitos " +
      "del backlog D1 traen criterios ejecutables. No es algo que el código pueda " +
      "arreglar hacia atrás.",
  },
  /*
   * VT-TST-CORE-001 estaba aquí hasta el 21-09-2026, declarado «a medias (P0)»:
   * «la suite existe y corre en cada corrida de la puerta; lo que no hay es
   * DEPLOYMENT, no hay entorno desplegado tras el cual ejecutarla».
   *
   * Dejó de ser cierto ese mismo día. Hay despliegue --API en Railway con su
   * commit declarado, web en Vercel-- y `scripts/desplegar-api.sh` ya no termina
   * cuando la imagen se sube: espera a que producción sirva ese commit y corre
   * la verificación, y FALLA si no converge.
   *
   * Lo que había antes era un recado impreso para que alguien lo copiara a mano.
   * Un paso manual después de desplegar es un paso que se salta, y saltárselo es
   * lo que dejó producción veinte horas sirviendo código viejo el 17-09.
   *
   * Se borra porque el guion ya lo cita. Lo que el guion NO puede ver está
   * escrito en él: sin `railway` autenticado la comprobación del commit degrada
   * a NO MEDIDO y sólo queda el sondeo de rutas, que caza un API viejo
   * únicamente si el código nuevo añade rutas.
   */
  {
    id: "VT-TST-E2E-006",
    estado: "parado en una decisión",
    motivo:
      "«Validar colaboración interregional autorizada de extremo a extremo». No se puede " +
      "probar lo que no existe: es la sexta consecuencia de la decisión 1, el modelo de " +
      "región.",
  },
  {
    id: "VT-TST-DR-001",
    estado: "no es código de esta aplicación",
    motivo:
      "«Ejecutar prueba completa de backup y restore». Necesita el despliegue real y su " +
      "base real; es la pareja de VT-SEC-BACK-002 y se cierra con ella.",
  },

  /* ─── Experiencia de uso (familia UX) ──────────────────────────────────── */
  {
    id: "VT-UX-FRM-001",
    estado: "no está",
    motivo:
      "«Progressive disclosure en formularios complejos». Medido: CERO elementos " +
      "`<details>` y ningún acordeón en todo el front. Los formularios largos —la " +
      "pre-evaluación de fomento, la ficha de proyecto— se muestran enteros.",
  },
  {
    id: "VT-UX-FRM-003",
    estado: "a medias",
    motivo:
      "«Evitar solicitar nuevamente datos ya conocidos y autorizados». Lo que el " +
      "producto no vuelve a pedir es la ORGANIZACIÓN: nunca se escribe, sale del " +
      "contexto de sesión (ADR-026). Más allá de eso no hay prellenado desde datos ya " +
      "guardados; cada formulario empieza vacío.",
  },
  {
    id: "VT-UX-NOT-001",
    estado: "no está",
    motivo:
      "«Permitir preferencias de notificación para comunicaciones no críticas». No hay " +
      "notificaciones de ningún tipo —ni correo, ni en la aplicación—, así que tampoco " +
      "sus preferencias. Y las preferencias son la parte fácil: lo que falta primero es " +
      "decidir qué comunica el producto y por qué canal.",
  },
  {
    id: "VT-UX-ONB-001",
    estado: "no está",
    motivo:
      "«Onboarding institucional guiado con pasos y estado». No existe. Hoy una " +
      "institución nueva aparece en el producto porque alguien de plataforma la crea y " +
      "le da una membresía; no hay recorrido guiado ni estado de avance.",
  },

  /*
   * ─── Gobernanza de requisitos (familia REQ) ──────────────────────────────
   *
   * Casi toda esta familia es PROCESO: cómo se gestiona la línea base, quién
   * responde de qué, qué se puede reabrir. Su evidencia son los documentos de
   * gobernanza y las actas, no el repositorio. Declararlas «hechas» porque el
   * proceso existe en alguna parte sería exactamente lo que este control
   * impide; declararlas «no están» sería igual de falso, porque no es al
   * código a quien le tocaba.
   *
   * Las cuatro que SÍ toca el código —el conteo mecánico, la trazabilidad del
   * backlog, la conservación de identificadores y las dos de arquitectura— están
   * citadas y no aquí.
   */
  {
    id: "VT-REQ-GOV-001",
    estado: "es proceso, no código",
    motivo:
      "«Después de Baseline no se permiten cambios semánticos silenciosos». El control " +
      "de trazabilidad detecta que un identificador citado desaparezca del registro, " +
      "pero un cambio de SEMÁNTICA con el mismo identificador no lo ve nadie desde el " +
      "código: haría falta comparar el texto de la obligación entre versiones del " +
      "anexo, y de este anexo hay una sola versión.",
  },
  {
    id: "VT-REQ-GOV-002",
    estado: "es proceso, no código",
    motivo:
      "«Resolver formalmente ambigüedades significativas antes de implementar». El " +
      "repositorio lo practica —DECISIONES_PENDIENTES lista las que están abiertas y el " +
      "código deniega por defecto donde falta la decisión— pero «formalmente» es un " +
      "acto de gobierno con acta, y eso no vive aquí.",
  },
  {
    id: "VT-REQ-GOV-004",
    estado: "es proceso, no código",
    motivo:
      "«Asignar un owner accountable único a cada requisito crítico». El registro ANX-01 " +
      "tiene columna «Owner principal» y está rellena; que esa persona exista, lo sepa y " +
      "responda no lo puede comprobar un guion.",
  },
  {
    id: "VT-REQ-GOV-005",
    estado: "es proceso, no código",
    motivo:
      "«No reabrir decisiones aprobadas sin nueva evidencia o causa válida». Es una regla " +
      "sobre reuniones. Lo más cerca que está el repositorio es la convención de que las " +
      "secciones fechadas de ESTADO_MEDIDO no se reescriben: lo que se corrige, se " +
      "corrige diciendo qué decía antes.",
  },
  {
    id: "VT-REQ-GOV-006",
    estado: "es proceso, y merece revisarse",
    motivo:
      "«No declarar Baseline con open issues críticos que puedan alterar el producto». La " +
      "línea base SE DECLARÓ, y el registro de incidencias abiertas es ANX-05. Comprobar " +
      "si alguna era crítica y alteraba el producto es arqueología de gobernanza, no " +
      "código; queda señalado porque hoy hay al menos cinco decisiones pendientes que sí " +
      "alteran el producto y siguen abiertas.",
  },
  {
    id: "VT-REQ-PRI-001",
    estado: "es proceso, no código",
    motivo:
      "«No diferir P0 únicamente para cumplir calendario». Es una regla sobre cómo se " +
      "decide, no sobre qué hace el software. Lo que el repositorio sí aporta es el " +
      "número: hoy 72 de 156 P0 están citados en el código, y ese dato es el que hace " +
      "posible discutirlo.",
  },
  {
    id: "VT-REQ-BLD-002",
    estado: "es proceso, no código",
    motivo:
      "«Todo componente crítico tendrá responsable humano capaz de comprenderlo y " +
      "mantenerlo». Es sobre personas. Lo que el código puede hacer por ello es lo que " +
      "hace: explicar por qué cada control existe, en el archivo donde vive.",
  },
  /*
   * VT-REQ-ARCH-002 estaba aquí hasta el 21-09-2026, declarado «NO ESTÁ, y es P0
   * de arquitectura». Su motivo decía que no existía modelo de región y que
   * `organization.ecosystem_id` era un uuid sin tabla detrás.
   *
   * Dejó de ser cierto en dos pasos: la 0057 trajo el catálogo del Estado —16
   * regiones y 346 comunas con su CUT— y la 0062 la relación que faltaba,
   * `organization_cobertura`, que es lo que «estructural» pedía. La decisión 1 de
   * DECISIONES_PENDIENTES quedó cerrada el 21-09-2026 y el porqué está en
   * `docs/adr/ADR-075`.
   *
   * Se borra porque el código ya lo cita, y `check-trazabilidad.mjs` se pondría
   * rojo si se dejara: una declaración de algo que sí aparece es una mentira que
   * envejece sola.
   */

  /* ─── Procesos de negocio (familia BPM) ────────────────────────────────── */
  {
    id: "VT-BPM-005",
    estado: "a medias",
    motivo:
      "«Los procesos deben ser configurables sin fragmentarse por cliente». Es la misma " +
      "carencia que VT-CORE-RF-004 y se cierra con ella: no hay una sola bifurcación de " +
      "código por cliente —lo que varía es DATO bajo RLS—, pero tampoco hay " +
      "configuración por organización: el umbral small-N, el proveedor de IA y el kill " +
      "switch son variables de entorno globales.",
  },
  {
    id: "VT-BPM-007",
    estado: "a medias",
    motivo:
      "«Cada objeto operacional crítico debe tener responsable identificable». Todo " +
      "objeto tiene AUTOR —`created_by`, en las 49 claves foráneas que apuntan a " +
      "identidad— pero autor no es responsable: medido al implementar VT-M01-RF-009, en " +
      "el esquema NO existe ninguna columna de asignación. Hoy la responsabilidad se " +
      "deduce del ámbito (quién tiene membresía y rol), y eso responde «quién puede», " +
      "no «quién debe».",
  },
  {
    id: "VT-BPM-010",
    estado: "no está, y ya no por falta de modelo",
    motivo:
      "«La colaboración interregional debe requerir autorización de ámbito». El motivo " +
      "anterior decía que no existe modelo de región y que autorizar cruzar un límite " +
      "inexistente sería teatro. Eso CADUCÓ el 21-09-2026: la 0057 trajo el catálogo y " +
      "la 0062 la cobertura, así que el límite existe y se puede cruzar de verdad. Lo " +
      "que falta ahora es la autorización en sí, y su decisión —quién la concede, con " +
      "qué alcance y por cuánto tiempo—, que no la responde el esquema. Ver ADR-075.",
  },

  /* ─── Modelo de datos (familia DAT) ────────────────────────────────────── */
  {
    id: "VT-DAT-006",
    estado: "no está",
    motivo:
      "«Modelo preparado para internacionalización técnica». Medido: no hay columna de " +
      "idioma ni tabla de traducciones en ninguna de las 61 tablas, y los textos de " +
      "catálogo —estados, roles, papeles— son literales en español dentro de los CHECK. " +
      "Prepararlo es una decisión de alcance: hoy el producto es de una región de Chile.",
  },
  {
    id: "VT-DAT-010",
    estado: "a medias",
    motivo:
      "«Versionar información cuando la evidencia o la trazabilidad lo requiera». Hay " +
      "versionado donde se decidió que hacía falta: `ai_interaction.prompt_version` deja " +
      "reconstruir con qué configuración se produjo una salida, y la sustitución de puesto " +
      "congela el rol traspasado. Lo que falta está identificado desde el 05-09 y sigue " +
      "abierto: el historial de versiones del documento de un ítem de checklist, donde " +
      "`file_id` es una columna y tendría que ser una lista.",
  },

  /* ─── Identidad y acceso (familia IAM) ─────────────────────────────────── */
  {
    id: "VT-IAM-RF-005",
    estado: "a medias (P0)",
    motivo:
      "«La autorización efectiva combina rol, ámbito, relación, atributos, estado del " +
      "objeto y políticas». Medido, hay CUATRO de los seis: rol y ámbito en " +
      "`active_role_grant`; relación en RLS (`organization_id = vt_current_org()`); " +
      "estado del objeto en los CHECK del motor —el de no autorrevisión de M03 mira " +
      "quién creó el desafío—. Faltan ATRIBUTOS: no hay ABAC en ninguna parte. " +
      "Declararlo citado sería contar cuatro sextos como seis.",
  },
  {
    id: "VT-IAM-RF-007",
    estado: "a medias",
    motivo:
      "«La administración institucional se limita al ámbito propio y puede delegarse " +
      "bajo control». La primera mitad ESTÁ: `AdminMembershipsController` administra " +
      "siempre `ctx.organizationId` (ADR-026) y cada consulta del repositorio repite " +
      "el filtro como segunda barrera. La segunda —delegar— es el act-as, parado en " +
      "`CR-VT-0001`.",
  },
  {
    id: "VT-IAM-RF-008",
    estado: "a medias",
    motivo:
      "«La designación del Operador Regional debe ser temporal, reemplazable y acotada " +
      "al ecosistema». Dos de tres: TEMPORAL —`membership.valid_from`/`valid_until` y " +
      "las mismas fechas en `role_grant`— y REEMPLAZABLE —la sustitución de puesto, " +
      "VT-M01-RF-009, cerrada el 06-09—. La tercera, «acotada al ecosistema», la " +
      "bloquea la decisión 1: no existe modelo de región, `organization.ecosystem_id` " +
      "es un uuid sin tabla detrás y nulo en las cinco organizaciones del seed.",
  },

  /* ─── Privacidad (familia PRIV) ────────────────────────────────────────── */
  {
    id: "VT-PRIV-RET-001",
    estado: "no está",
    motivo:
      "Política de retención por categorías. Medido: ninguna tabla tiene columna de " +
      "caducidad ni hay proceso de purga; lo único con vencimiento son las sesiones y " +
      "las invitaciones, que es otra cosa. Y «por categorías» exige decidir las " +
      "categorías y sus plazos, que es decisión con asesoría legal, no código.",
  },
  {
    id: "VT-PRIV-PORT-001",
    estado: "a medias",
    motivo:
      "Portabilidad de los datos del cliente. No hay exportación de los datos de una " +
      "organización en ningún formato COMPLETO. Desde el 06-09-2026 se exportan dos " +
      "catálogos —necesidades y desafíos— con su permiso y su registro, pero " +
      "portabilidad es «los datos del cliente», y el cliente tiene además convenios, " +
      "proyectos, indicadores, documentos y bitácora. Dos de once no es portabilidad; " +
      "lo que sí hay ya es el mecanismo donde colgarla. " +
      "19-09-2026: NO lo cierra `GET /mis-datos-personales`, y la distinción es la que " +
      "importa. Ese endpoint sirve el derecho de UNA PERSONA sobre SUS datos (Ley " +
      "21.719, acceso y portabilidad del titular). Esto otro es el derecho de la " +
      "ORGANIZACIÓN a llevarse lo suyo si se va de la plataforma. Confundirlos daría por " +
      "cumplido un requisito distinto, que es exactamente la falsa seguridad contra la " +
      "que avisa data/privacidad.md. Lo que el titular SÍ tiene ya vive en " +
      "apps/api/src/modules/privacidad/. " +
      "21-09-2026: sigue «a medias», y aquí está exactamente qué mitad falta. Se " +
      "midió el esquema: son TREINTA Y OCHO tablas con organization_id (no once) más " +
      "DOCE de segundo nivel que no la llevan y cuelgan de una que sí —actas de " +
      "reunión, participantes, miembros de proyecto, postulaciones a prácticas—. Las " +
      "cincuenta están clasificadas una por una en apps/api/src/modules/portabilidad/: " +
      "47 se sirven y 3 se omiten con motivo escrito (dos guardan credenciales vivas y " +
      "una es fontanería de la API). GET /mi-organizacion/datos las entrega como un " +
      "archivo de descarga, con las omisiones y sus motivos DENTRO, con apunte en la " +
      "bitácora en la misma transacción que la lectura, y sólo para el rol que " +
      "gestiona la institución. Un control de la puerta lee el esquema VIVO y se pone " +
      "ROJO si aparece una tabla de cualquiera de los dos niveles que nadie clasificó, " +
      "o si un orden o un via nombran una columna que no existe. Probado por los dos " +
      "lados, en vivo y con dobles. LO QUE FALTA: los BYTES de los documentos. Sale la " +
      "ficha de cada uno —nombre, tipo, tamaño, quién y cuándo— y no su contenido, que " +
      "vive en el almacenamiento de archivos y no cabe en un JSON. Irse de una " +
      "plataforma sin poder llevarse los documentos no es portabilidad completa, así " +
      "que esto no se cierra. 22-09-2026: resulta que los bytes SÍ viajaban --content es " +
      "bytea y el servicio hacía SELECT *-- mientras el archivo declaraba que no, y sin " +
      "tope en bytes eso era además un volcado capaz de matar el proceso. Ahora la " +
      "columna se excluye EN SQL, la exclusión se declara en la respuesta con su motivo, " +
      "y la puerta comprueba que la columna excluida existe --una mal escrita no da " +
      "error: entrega justo lo que se quería dejar fuera--. Verificado además que los " +
      "TRES sitios que suben documentos (necesidad, convenio, postulación a fondos) " +
      "tienen los tres su descarga. LO QUE FALTA para cerrarlo: un solo paquete que " +
      "incluya los bytes; hoy hay que pedir cada documento desde su pantalla.",
  },

  /* ─── Transversales (familia CORE) ────────────────────────────────────── */
  /*
   * VT-CORE-RF-002 estaba aquí hasta el 07-09-2026, y su motivo decía que faltaba
   * «el índice transversal» y que hacerlo «con ILIKE sobre trece tablas sería
   * prometer lo que no aguanta». Las dos cosas eran ciertas, y la segunda fue la
   * que dijo cómo hacerlo bien: `tsvector` con índice GIN, que viene en
   * PostgreSQL sin extensión ninguna. Migración 0047 y `modules/search/`.
   *
   * La declaración se borra porque el requisito ya se cita en el código. El propio
   * `check-trazabilidad.mjs` se pondría rojo si se dejara: una declaración de algo
   * que sí aparece es una mentira que envejece sola.
   */
  {
    id: "VT-CORE-RF-004",
    estado: "a medias",
    motivo:
      "«Configurabilidad sin bifurcar código por cliente». No hay una sola bifurcación " +
      "por cliente en el código —lo que varía por organización son DATOS bajo RLS—, y " +
      "eso es la mitad importante. Lo que no hay es configuración por organización: el " +
      "umbral small-N, el proveedor de IA y el kill switch son variables de entorno " +
      "globales, iguales para todos los tenants.",
  },

  /*
   * ─── Seguridad de operación (familia SEC) ────────────────────────────────
   *
   * Casi todas piden algo que NO es código de esta aplicación: una política del
   * proveedor de identidad, una opción del alojamiento, o un proceso. Hay
   * despliegue (Vercel/Railway), pero ninguna se ha VERIFICADO sobre él —eso
   * exige acceso autenticado a producción, #67—. Declararlas «hechas» porque el
   * proveedor lo haría por nosotros, sin medirlo, sería exactamente el patrón
   * que este control existe para impedir.
   */
  /*
   * VT-SEC-IAM-003 —MFA en funciones privilegiadas— estuvo declarado aquí y ya
   * no lo está: dejó de ser un hueco silencioso para pasar a ser una respuesta
   * que la aplicación da. `decidirSegundoFactor` en `platform-admin.controller`
   * lo nombra y dice, según el emisor configurado, si el segundo factor no es
   * gestionable desde aquí (Google directo), o no es verificable desde aquí
   * (proveedor propio), y qué haría falta. Eso es código y está probado, así que
   * la declaración caducó y el control la rechaza con razón.
   *
   * Lo que NO cambió: sigue sin haber MFA. Citado significa «el código nombra el
   * requisito», no «el requisito está cumplido». El cumplimiento depende del
   * tenant del proveedor de identidad (ADR-069/070), que es el bloqueo A6 y una
   * decisión humana. La diferencia entre antes y ahora es que quien administra
   * la plataforma lo lee en pantalla en vez de que se lo calle el producto.
   */
  {
    id: "VT-SEC-AUTH-001",
    estado: "no es código de esta aplicación",
    motivo:
      "Exigir MFA en funciones privilegiadas, escrito dos veces en el registro: " +
      "esta entrada es el duplicado de VT-SEC-IAM-003. La autenticación se delega " +
      "en OIDC —Auth0 en el despliegue previsto— y el MFA es una política del " +
      "proveedor de identidad, no del producto: medido, no hay una sola línea de " +
      "MFA en el código, `auth.service.ts` consume el callback y nada más. Además " +
      "hace falta decidir QUÉ funciones cuentan como privilegiadas, que es producto.",
  },
  {
    id: "VT-SEC-IAM-004",
    estado: "parado en una decisión",
    motivo:
      "El acceso de soporte de Digital Ventures, excepcional y auditado, es el act-as, " +
      "y el act-as está parado en `CR-VT-0001` sin firmar. Su historia está en la " +
      "primera sección de ESTADO_MEDIDO: figuró como verificado meses sin haber " +
      "funcionado nunca.",
  },
  {
    id: "VT-SEC-ADM-001",
    estado: "parado en una decisión",
    motivo: "La misma que VT-SEC-IAM-004, escrita dos veces en el registro.",
  },
  {
    id: "VT-SEC-IAM-007",
    estado: "no está",
    motivo:
      "Recuperación y acceso de emergencia sin romper trazabilidad. No existe ningún " +
      "camino de acceso de emergencia en el código, y añadirlo antes de decidir el de " +
      "soporte (CR-VT-0001) sería abrir la puerta ancha antes que la estrecha.",
  },
  {
    id: "VT-SEC-ADM-002",
    estado: "no está",
    motivo: "Break-glass. La misma que VT-SEC-IAM-007.",
  },
  {
    id: "VT-SEC-CRYPT-001",
    estado: "no es código de esta aplicación",
    motivo:
      "Cifrar en tránsito. Lo termina la plataforma de alojamiento (Vercel/Railway), no el " +
      "código de esta aplicación, y no se ha verificado sobre el despliegue (#67). " +
      "Medido en el repositorio: el entorno local corre con `PGSSLMODE=disable` y no hay " +
      "terminación TLS en ninguna parte del código.",
  },
  {
    id: "VT-SEC-CRYPT-002",
    estado: "no está",
    motivo:
      "Cifrar datos y archivos en reposo según riesgo. El cifrado de disco es del " +
      "alojamiento; el cifrado por columna NO está: medido, `pgcrypto` no se usa en " +
      "ninguna de las 33 migraciones. Y «según riesgo» exige decidir qué campos, que " +
      "es producto con asesoría legal.",
  },
  {
    id: "VT-SEC-BACK-001",
    estado: "no es código de esta aplicación",
    motivo:
      "Backups automáticos. Es configuración del alojamiento de la base, y no hay " +
      "despliegue. En el repositorio no hay nada de backups, ni debería.",
  },
  {
    id: "VT-SEC-BACK-002",
    estado: "no es código de esta aplicación",
    motivo:
      "Probar la restauración. Ésta es la que de verdad importa de las dos —un backup " +
      "sin restauración probada es una carpeta—, y por eso mismo no se puede simular: " +
      "necesita el despliegue real y su base real.",
  },
  {
    id: "VT-SEC-INT-001",
    estado: "no está",
    motivo:
      "Vincular credenciales de integración a ámbitos definidos. Hoy hay UNA integración " +
      "externa —el proveedor de IA— con una sola clave global. Atarla a ámbitos exige " +
      "primero que haya ámbitos que distinguir, y eso llega con la segunda integración.",
  },
  {
    id: "VT-SEC-AI-002",
    estado: "no está, y no puede estar todavía",
    motivo:
      "Filtros de autorización antes o durante el retrieval para IA. **No hay retrieval**: " +
      "el adaptador manda el texto de la necesidad del propio tenant y nada más " +
      "(contexto mínimo, VT-AI-PRIV-001). Un filtro sobre una recuperación que no existe " +
      "sería teatro; el día que haya índice, el filtro va DELANTE.",
  },

  {
    id: "VT-M01-RF-008",
    estado: "parado en una decisión",
    motivo:
      "Es el act-as, y el act-as está parado en CR-VT-0001, sin firmar. Su historia " +
      "está en la primera sección de ESTADO_MEDIDO: figuró como verificado meses sin " +
      "haber funcionado nunca. Implementarlo antes de que se firme sería repetirlo.",
  },
  {
    id: "VT-M02-RF-004",
    estado: "no está",
    motivo:
      "Búsqueda semántica asistida por IA. Cero coincidencias de `semantic`/`semántica` " +
      "en todo el código. Pide decidir antes con qué se indexa —no hay extensión de " +
      "vectores en las 31 migraciones— y eso es infraestructura, no una pantalla.",
  },
  {
    id: "VT-M05-RF-012",
    estado: "no está",
    motivo:
      "Relacionar proyecto con indicadores y evidencias. Medido en el esquema: " +
      "`indicator_measurement` tiene `scope_level` y `organization_id`, y NINGUNA " +
      "columna de proyecto; no hay forma de colgar una medición de un proyecto.",
  },
  {
    id: "VT-M05-RF-013",
    estado: "no está (P2)",
    motivo:
      "Agrupar proyectos en portafolios. No hay tabla de portafolio en las 59 del " +
      "esquema, ni nada que se le parezca.",
  },
  {
    id: "VT-M10-RF-009",
    estado: "no está (P2)",
    motivo:
      "Exportar informes configurables. Hay exportación de DOCUMENTOS en M13 " +
      "(`funding-document.service.ts`, `agreement-document.service.ts`), que es otra " +
      "cosa: no hay salida configurable del tablero de indicadores.",
  },
  {
    id: "VT-M04-RF-009",
    estado: "no está, y ya no por falta de modelo",
    motivo:
      "Ampliar búsqueda interregional sólo cuando esté autorizada. El motivo anterior " +
      "decía que no existe modelo de región y que autorizar cruzar un límite inexistente " +
      "sería teatro. CADUCÓ el 21-09-2026: la 0057 trajo el catálogo del Estado y la " +
      "0062 la cobertura por organización, así que la búsqueda ya tiene un límite que " +
      "ampliar. Falta la autorización, que comparte decisión con la colaboración " +
      "interregional y no la responde el esquema. Ver ADR-075.",
  },
  {
    id: "VT-M10-RF-005",
    estado: "no está",
    motivo:
      "Construir tableros por perfil. Medido: el tablero se compone por ÁMBITO " +
      "(`indicator_measurement.scope_level`, con 'organizacion' y 'plataforma'), no " +
      "por perfil de quien mira; no hay nada que elija qué tarjetas ve cada rol.",
  },
  {
    id: "VT-M12-RF-008",
    estado: "necesita algo de fuera",
    motivo:
      "Permitir evaluación de agentes. Pide un conjunto dorado de necesidades reales " +
      "con su estructura esperada, y eso sólo puede venir del cliente: un fixture " +
      "generado por nosotros no es oráculo. Ya pasó una vez en este proyecto, con RUT " +
      "de un script propio que traían mal el módulo 11 y pasaron por oráculo.",
  },
  {
    id: "VT-M12-RF-009",
    estado: "necesita algo de fuera",
    motivo:
      "Permitir fallback cuando un proveedor falle. Hay dos adaptadores, pero uno es " +
      "el mock: caer al mock en silencio sería peor que fallar, porque devolvería " +
      "texto plausible presentado como salida de un modelo. Necesita un SEGUNDO " +
      "proveedor real antes de que el fallback signifique algo.",
  },
];
