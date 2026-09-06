/**
 * Los requisitos de ANX-08 que HOY no están citados en ninguna parte del código,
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
    id: "VT-M01-RF-002",
    estado: "no está (P0)",
    motivo:
      "Unidades organizacionales jerárquicas. Medido en el esquema: `organization` " +
      "tiene id, legal_name, kind, ecosystem_id y created_at, y NINGUNA columna de " +
      "padre; no hay tabla de unidad. El modelo de autorización sí las anticipa " +
      "—`role_grant.scope_type` admite 'unit' desde la migración 0005—, así que el " +
      "ámbito está reservado y lo que falta es el árbol.",
  },
  {
    id: "VT-M01-RF-009",
    estado: "no está (P0)",
    motivo:
      "Sustituir Operador Regional sin pérdida de continuidad. Las piezas existen: " +
      "`role_grant` tiene `valid_from`/`valid_until`, `status`, `granted_by` y " +
      "`reason`, y las membresías se revocan y reactivan. Lo que no existe es la " +
      "OPERACIÓN de traspaso: nada entrega el ámbito de un gestor regional a otra " +
      "identidad garantizando que no queda hueco entre una y otra. Y hoy tropieza " +
      "además con la decisión 4-bis: la Secretaría Técnica no ve lo de otra " +
      "organización, porque la política de RLS es sólo `organization_id = vt_current_org()`.",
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

/**
 * Identificadores citados en el repositorio que NO existen en ANX-08 hoja 4.
 * Cada uno es una contradicción entre dos documentos de la línea base, y la
 * decisión de cuál manda es del dueño; lo que no puede es quedarse sin nombrar.
 */
export const CITADOS_FUERA_DE_ANX08 = [
  {
    id: "VT-M12-RF-011",
    motivo:
      "No está en ANX-08 hoja 4, y en `definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv` " +
      "figura como P0 en tres filas (VT-ES-0071, VT-ES-0072, VT-TST-P0-064) con su " +
      "verificación VT-VER-M12-RF-011: «AI Orchestration Layer». Dos documentos de la " +
      "línea base no dicen lo mismo sobre un P0.",
  },
];
