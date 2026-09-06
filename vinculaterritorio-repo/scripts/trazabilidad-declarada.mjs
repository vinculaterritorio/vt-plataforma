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
   * código: se cumple midiéndolo sobre algo desplegado, durante un tiempo. Este
   * proyecto no tiene despliegue, así que ninguno está medido, y decir lo
   * contrario sería inventar la cifra más fácil de inventar que existe.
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
    estado: "no medido",
    motivo:
      "«Lecturas p95 <= 2 s bajo carga baseline». No hay medición de percentiles ni definición de la carga baseline. Lo unico medido hoy es una prueba de 50 GET en paralelo que exige menos de 5 s, en la suite del API.",
  },
  {
    id: "VT-NFR-PERF-002",
    estado: "no medido",
    motivo:
      "«Escrituras p95 <= 2,5 s». Lo mismo que PERF-001: falta el instrumento, no el codigo.",
  },
  {
    id: "VT-NFR-PERF-003",
    estado: "no medido",
    motivo:
      "«Busqueda estructurada p95 <= 3 s». Igual, y ademas las busquedas actuales no estan paginadas, asi que el percentil dependeria del tamano de la coleccion.",
  },
  {
    id: "VT-NFR-PERF-004",
    estado: "no aplica todavia",
    motivo:
      "«Busqueda semantica, primeros resultados utiles <= 5 s p95». No hay busqueda semantica: misma ausencia que VT-M02-RF-004 y VT-AI-RAG-001.",
  },
  {
    id: "VT-NFR-PERF-005",
    estado: "no medido",
    motivo:
      "«Dashboard estandar p95 <= 5 s». El tablero de indicadores existe y su latencia no se mide.",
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
    id: "VT-NFR-OBS-001",
    estado: "no está",
    motivo:
      "«Health checks para componentes criticos». No hay endpoint de salud. Con la aplicacion sin desplegar no habria quien lo consultara, pero es de lo primero que hace falta el dia que se despliegue.",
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
    id: "VT-NFR-DEP-003",
    estado: "no está",
    motivo:
      "«Rollback o roll-forward seguro». Las migraciones no traen vuelta atras, y con datos vivos la vuelta atras de un esquema casi nunca es segura: la estrategia realista es roll-forward, y no esta escrita como decision en ninguna parte.",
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
    id: "VT-AI-SEC-003",
    estado: "no está (P0), y conviene leerlo",
    motivo:
      "«Tratar contenido recuperado como datos y proteger frente a prompt injection». No hay contenido recuperado, pero SÍ hay contenido de usuario que viaja al modelo: el texto de la necesidad, escrito por una persona de la empresa. Hoy no se sanea ni se delimita de ninguna forma. El riesgo es menor porque la salida no se persiste ni ejecuta nada -sólo se muestra como sugerencia-, pero la protección no existe.",
  },
  {
    id: "VT-AI-ARCH-002",
    estado: "necesita algo de fuera",
    motivo:
      "«Fallback controlado entre modelos o hacia modo degradado». El modo degradado SÍ está -si la IA cae, se sigue guardando: VT-BPM-003-. El fallback entre modelos no, y necesita un segundo proveedor real: caer al mock en silencio devolvería texto plausible presentado como salida de un modelo. Misma causa que VT-M12-RF-009.",
  },
  {
    id: "VT-AI-01-002",
    estado: "a medias",
    motivo:
      "«Diferenciar información declarada de sugerencias IA». Existe donde más duele -funding_prescreen.origin separa ia de manual- pero no en need ni challenge, donde ninguna columna dice qué vino de la máquina. Es la misma carencia que VT-M12-RF-010 y VT-DAT-002, y las tres se cierran con una columna.",
  },
  {
    id: "VT-AI-01-004",
    estado: "a medias",
    motivo:
      "«Permitir aceptar, corregir o rechazar sugerencias». Aceptar y rechazar existen de facto: la salida NO se persiste, así que la persona copia lo que quiera y descarta el resto. Lo que no hay es registro de qué se aceptó: nada distingue después un texto escrito de uno adoptado de una sugerencia, que es justo lo que VT-M12-RF-010 pide.",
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
    id: "VT-AI-GOV-003",
    estado: "no está",
    motivo:
      "«Señalar cuando información temporal pueda estar desactualizada». La fecha de verificación se guarda y es obligatoria, pero nada calcula ni marca si es vieja. Misma carencia que VT-INT-FUND-002, y falta antes decidir el umbral.",
  },
  {
    id: "VT-AI-GOV-004",
    estado: "a medias",
    motivo:
      "«Feature flags por agente, módulo o institución». Por AGENTE sí: ai_agent.enabled apaga uno solo en caliente. Por institución no: la configuración de IA -proveedor, kill switch global- son variables de entorno iguales para todos los tenants. Misma raíz que VT-CORE-RF-004.",
  },
  {
    id: "VT-AI-GOV-005",
    estado: "es proceso, y hoy no hay producción (P0)",
    motivo:
      "«Impedir cambios críticos de agentes directamente a producción sin pruebas y aprobación». La puerta impide liberar con algo roto, y el catálogo de agentes está bajo migración, así que cambiarlo deja rastro. Lo que no existe es la producción: la rama va 98 commits por delante y GitHub Actions no ha corrido nunca.",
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
    id: "VT-INT-ARCH-004",
    estado: "a medias (P0)",
    motivo:
      "«Garantizar idempotencia cuando una operación repetida represente el mismo hecho». Hay idempotencia donde se decidió: crear una membresía que ya existe revocada REACTIVA en vez de duplicar, y clasificar dos veces el mismo desafío da 409. Lo que no hay es un mecanismo general —claves de idempotencia en las peticiones— porque no hay quien llame dos veces: no existe cliente externo.",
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
  {
    id: "VT-INT-IMP-001",
    estado: "no está",
    motivo:
      "«Las importaciones deben validar, previsualizar, reportar errores y requerir confirmación». No hay importaciones de ningún tipo. Cuando las haya, las cuatro condiciones van con ellas.",
  },
  {
    id: "VT-INT-EXP-001",
    estado: "no está (P0)",
    motivo:
      "«Distinguir permiso de visualización de permiso de exportación masiva». No hay exportación masiva —ver VT-SEC-EXP-001—, así que tampoco su permiso separado. Es la misma carencia contada tres veces en el registro.",
  },
  {
    id: "VT-INT-FUND-002",
    estado: "no está",
    motivo:
      "«Marcar oportunidades como pendientes de verificación cuando su frescura sea insuficiente». La fecha de verificación se guarda y es obligatoria, pero nada calcula si es vieja ni lo marca. Falta además decidir el umbral, que es producto.",
  },
  {
    id: "VT-INT-STO-001",
    estado: "a medias (P0)",
    motivo:
      "«Abstraer almacenamiento de archivos con controles de permisos, cifrado y versiones». Medido: los archivos viven en la base como `bytea` en `file_asset`, con `organization_id` y RLS. Los PERMISOS son la parte fuerte y están; abstracción no hay —es PostgreSQL directo, sin adaptador—, cifrado tampoco, y versiones tampoco (es el mismo hueco que el historial de documentos de checklist).",
  },
  {
    id: "VT-INT-SEC-001",
    estado: "no está",
    motivo:
      "«Analizar archivos antes de considerarlos seguros». Hay lista blanca de mime y tope de tamaño (VT-SEC-FILE-001) pero NINGÚN análisis de contenido: un PDF con carga maliciosa pasa. Es lo primero que hay que añadir el día que los archivos salgan de la organización que los subió.",
  },
  {
    id: "VT-INT-API-001",
    estado: "no aplica todavía",
    motivo:
      "«Versionar contratos de APIs externas». No hay API expuesta a terceros. La interna lleva prefijo `/api/v1`, que es el gesto correcto para cuando la haya.",
  },
  {
    id: "VT-INT-API-002",
    estado: "no está",
    motivo:
      "«Rate limiting apropiado». No hay ninguno, ni siquiera para el login. Con la aplicación sin desplegar el riesgo es teórico; con ella desplegada, no.",
  },
  {
    id: "VT-INT-RES-001",
    estado: "no está",
    motivo:
      "«Retries controlados, limitados e idempotentes». No hay reintentos en ninguna llamada externa: si el proveedor de IA falla, se degrada y se sigue (VT-BPM-003). Es una decisión defendible y no está escrita como tal en ninguna parte.",
  },
  {
    id: "VT-INT-OBS-001",
    estado: "no está",
    motivo:
      "«Health operacional de integraciones». No hay endpoint de salud ni panel: lo más cerca es que el consumo de IA se registra y se puede leer. Sin despliegue no hay a quién avisar.",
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
  {
    id: "VT-TST-CORE-001",
    estado: "a medias (P0)",
    motivo:
      "«Ejecutar smoke suite tras deployments relevantes». La suite existe " +
      "—`smoke.test.ts`, que comprueba los contratos que el front asume del API— y corre " +
      "en cada corrida de la puerta. Lo que no hay es DEPLOYMENT: no hay entorno " +
      "desplegado tras el cual ejecutarla.",
  },
  {
    id: "VT-TST-E2E-001",
    estado: "a medias (P0)",
    motivo:
      "«Validar el flujo principal necesidad → desafío → matching → proyecto → resultado " +
      "→ conocimiento». Cada TRAMO tiene su spec de navegador y todos pasan; lo que no " +
      "existe es una prueba que lo recorra ENTERO de una vez. Y la diferencia no es " +
      "cosmética: lo que un recorrido completo mide y seis parciales no es que la salida " +
      "de un tramo sirva de entrada al siguiente.",
  },
  {
    id: "VT-TST-E2E-006",
    estado: "parado en una decisión",
    motivo:
      "«Validar colaboración interregional autorizada de extremo a extremo». No se puede " +
      "probar lo que no existe: es la sexta consecuencia de la decisión 1, el modelo de " +
      "región.",
  },
  {
    id: "VT-TST-SEC-TEN-003",
    estado: "no está, porque no hay qué probar",
    motivo:
      "«Probar aislamiento cross-tenant en exportaciones». No hay exportaciones masivas " +
      "—ver VT-SEC-EXP-001—, así que la prueba no tiene sujeto. Cuando se escriba la " +
      "exportación, esta prueba va con ella y no después.",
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
    id: "VT-UX-WQ-001",
    estado: "a medias",
    motivo:
      "«Bandeja de trabajo con pendientes y próxima acción». Misma carencia que " +
      "VT-CORE-RF-001 y se cierra con ella: la pantalla «Mi trabajo» existe y no trae " +
      "ni pendientes ni próxima acción. Los plazos ya están en el modelo, así que es " +
      "agregación de lo que hay.",
  },
  {
    id: "VT-UX-NEXT-001",
    estado: "a medias",
    motivo:
      "«Mostrar estado actual y siguiente acción en procesos relevantes». El estado SÍ " +
      "se muestra, con etiqueta legible. La siguiente acción está IMPLÍCITA —qué botones " +
      "quedan habilitados— y no escrita. Medido: ni «siguiente» ni «próxima» aparecen en " +
      "el componente del ciclo del desafío, que es el proceso más largo del producto.",
  },
  {
    id: "VT-UX-STATE-001",
    estado: "a medias",
    motivo:
      "«Presentar estados comprensibles, motivo y siguiente paso». Dos de tres: " +
      "`services/labels.ts` traduce cada estado y cada tipo de evento a lenguaje de " +
      "persona, y el motivo se muestra donde existe (el cierre de un desafío lo exige de " +
      "diez caracteres). El siguiente paso, no: ver VT-UX-NEXT-001.",
  },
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
  {
    id: "VT-REQ-ARCH-002",
    estado: "NO ESTÁ, y es P0 de arquitectura",
    motivo:
      "«La multirregionalidad debe ser estructural desde V1.0». No lo es: no existe " +
      "modelo de región. `organization.ecosystem_id` es un uuid sin tabla detrás, sin " +
      "clave foránea y nulo en las cinco organizaciones del seed. Es la MISMA causa que " +
      "bloquea VT-M02-RF-007, VT-M04-RF-009, VT-M10-RF-004 y VT-BPM-010 —la decisión 1 " +
      "de DECISIONES_PENDIENTES—, pero éste es el que dice lo caro: los otros cuatro son " +
      "funcionales y este es de ARQUITECTURA y P0. Cuanto más tarde se decida, más caro " +
      "sale, porque «estructural» significa que atraviesa el esquema.",
  },

  /* ─── Procesos de negocio (familia BPM) ────────────────────────────────── */
  {
    id: "VT-BPM-002",
    estado: "a medias (P0)",
    motivo:
      "«Las transiciones críticas deben registrar actor, fecha, estado anterior, estado " +
      "nuevo y motivo». Cuatro de cinco: el ACTOR es `audit_event.actor_identity`, la " +
      "FECHA es `occurred_at`, el ESTADO NUEVO va en el propio tipo de evento " +
      "—ChallengeAdmitted, ChallengeClosed— y el MOTIVO vive en la columna del dominio " +
      "(`closure_reason`) desde la migración 0040. El ESTADO ANTERIOR no se registra: " +
      "se deduce del evento previo. Es reconstruible —eso es VT-BPM-004— pero no está " +
      "escrito, y el requisito dice registrar.",
  },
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
    id: "VT-BPM-008",
    estado: "a medias",
    motivo:
      "«Debe poder medirse el tiempo de ciclo y el tiempo en estado». El dato ESTÁ: cada " +
      "transición deja su evento con fecha, así que las dos medidas se calculan de la " +
      "bitácora. Lo que no hay es quien las calcule ni dónde verlas; el tablero de " +
      "indicadores no las trae. Es agregación de lo que ya existe, no modelo nuevo.",
  },
  {
    id: "VT-BPM-010",
    estado: "parado en una decisión",
    motivo:
      "«La colaboración interregional debe requerir autorización de ámbito». Es la " +
      "cuarta que bloquea la decisión 1: no existe modelo de región. Autorizar cruzar " +
      "un límite que no existe sería teatro, igual que en VT-M04-RF-009.",
  },

  /* ─── Modelo de datos (familia DAT) ────────────────────────────────────── */
  {
    id: "VT-DAT-002",
    estado: "a medias",
    motivo:
      "«Distinguir datos declarados, calculados y generados o sugeridos por IA». Existe " +
      "donde más duele —`funding_prescreen.origin` separa `ia` de `manual` (VT-M13-RF-012, " +
      "P0) y las fórmulas de indicadores nacen `propuesta` hasta que alguien las firma— " +
      "pero NO como modelo general: en `need` y `challenge` no hay ninguna columna que " +
      "diga qué vino de la máquina. Es la misma carencia que VT-M12-RF-010, y se cierra " +
      "con ella.",
  },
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
    estado: "no está",
    motivo:
      "Portabilidad de los datos del cliente. No hay exportación de los datos de una " +
      "organización en ningún formato. Comparte causa con VT-SEC-EXP-001: cuando se " +
      "escriba la exportación, el control de exportaciones masivas va con ella.",
  },

  /* ─── Transversales (familia CORE) ────────────────────────────────────── */
  {
    id: "VT-CORE-RF-001",
    estado: "a medias",
    motivo:
      "«Bandeja de trabajo con pendientes, decisiones, plazos y atrasos». Hay pantalla " +
      "de inicio —«Mi trabajo»— y no tiene ninguna de las cuatro cosas: medido, ni " +
      "«pendiente», ni «plazo», ni «atraso» aparecen en ella. Los plazos existen en el " +
      "modelo (`project.deadline`, `milestone`, `funding_call`), así que la bandeja " +
      "es agregación de lo que ya hay, no modelo nuevo.",
  },
  {
    id: "VT-CORE-RF-002",
    estado: "no está",
    motivo:
      "Búsqueda global transversal sobre objetos autorizados. No existe: cada módulo " +
      "busca lo suyo. La mitad difícil —«autorizados»— sí está resuelta de antemano " +
      "por RLS, igual que en VT-SEC-SEARCH-001; lo que falta es el índice transversal, " +
      "y hacerlo con ILIKE sobre trece tablas sería prometer lo que no aguanta.",
  },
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
   * proveedor de identidad, una opción del alojamiento, o un proceso. Y el
   * proyecto no tiene despliegue: la rama va 86 commits por delante de
   * `origin/main` y GitHub Actions no ha corrido nunca. Declararlas «hechas»
   * porque el proveedor lo haría por nosotros sería exactamente el patrón que
   * este control existe para impedir.
   */
  {
    id: "VT-SEC-IAM-003",
    estado: "no es código de esta aplicación",
    motivo:
      "Exigir MFA en funciones privilegiadas. La autenticación se delega en OIDC " +
      "—Auth0 en el despliegue previsto— y el MFA es una política del proveedor de " +
      "identidad, no del producto: medido, no hay una sola línea de MFA en el código, " +
      "`auth.service.ts` consume el callback y nada más. Además hace falta decidir QUÉ " +
      "funciones cuentan como privilegiadas, que es producto.",
  },
  {
    id: "VT-SEC-AUTH-001",
    estado: "no es código de esta aplicación",
    motivo: "La misma que VT-SEC-IAM-003, escrita dos veces en el registro.",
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
      "Cifrar en tránsito. Lo termina la plataforma de alojamiento, y no hay despliegue. " +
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
    id: "VT-SEC-EXP-001",
    estado: "no está",
    motivo:
      "Controlar y auditar exportaciones masivas. Medido: hay descarga de DOCUMENTOS " +
      "en M13 y M06, que es otra cosa; no existe ninguna exportación masiva, ni por " +
      "tanto su control. Cuando exista, el control va con ella.",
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
    id: "VT-SEC-IR-001",
    estado: "no está",
    motivo:
      "Registrar incidentes de seguridad con alcance, impacto, acciones y cierre. No " +
      "existe registro de incidentes: `audit_event` y `auth_event` registran hechos del " +
      "producto, no incidentes. Es un proceso con su tabla, y hoy no hay ni una ni otro.",
  },

  {
    id: "VT-M01-RF-007",
    estado: "a medias",
    motivo:
      "La vigencia existe: `membership` tiene `valid_from` y `valid_until`. Lo que no " +
      "existe es la INVITACIÓN: hoy un administrador crea la membresía directamente " +
      "(`POST memberships`, con revocar y reactivar). `collaboration_invitation` no " +
      "sirve aquí, es de VT-M04-RF-006 y va entre organizaciones, no a un usuario.",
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
    id: "VT-M12-RF-010",
    estado: "no está",
    motivo:
      "Distinguir sugerencia de IA de dato validado. Medido: ni `need` ni `challenge` " +
      "tienen columna que marque qué vino de la máquina, y `ai_interaction` registra " +
      "QUE hubo una interacción sobre un sujeto, no QUÉ dato sugirió. El patrón que " +
      "falta ya existe en M13: `funding_prescreen.origin` (VT-M13-RF-012).",
  },
  {
    id: "VT-M04-RF-009",
    estado: "parado en una decisión",
    motivo:
      "Ampliar búsqueda interregional sólo cuando esté autorizada. Es una de las tres " +
      "que bloquea la decisión 1 de DECISIONES_PENDIENTES: no existe modelo de región " +
      "—`organization.ecosystem_id` es un uuid sin tabla detrás, sin clave foránea y " +
      "nulo en las cinco organizaciones del seed—. Autorizar cruzar un límite que no " +
      "existe sería teatro.",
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
