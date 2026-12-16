/**
 * Longitudes mínimas que el API impone y la pantalla anuncia (#274).
 *
 * Viven aquí, y no repetidas a cada lado, porque es un CONTRATO: el servicio del
 * API las usa para rechazar y la pantalla para no ofrecer el envío por debajo.
 * Hasta el 29-09-2026 el API exigía 3 caracteres en el título de un activo, una
 * brecha, un grupo o una oferta, y las pantallas habilitaban «Guardar» desde el
 * primero: la persona llenaba, enviaba y recibía un error que la pantalla pudo
 * evitar. Con dos números escritos a mano, uno de los dos acaba cambiando solo.
 *
 * Se cuentan sobre el texto RECORTADO (`trim()`), igual a los dos lados.
 *
 * El servidor sigue siendo quien lo impone; la pantalla sólo evita un viaje que
 * iba a volver en 400.
 */

/** knowledge.service.ts · `crearActivo` y `actualizarActivo`. */
export const MIN_TITULO_ACTIVO = 3;

/** training.service.ts · alta de brecha formativa. */
export const MIN_TITULO_BRECHA = 3;

/** training.service.ts · alta de grupo de brechas. */
export const MIN_TITULO_GRUPO = 3;

/** training.service.ts · alta de oferta formativa. */
export const MIN_TITULO_OFERTA = 3;

/** training.service.ts · a nombre de quién va una inscripción. */
export const MIN_NOMBRE_INSCRIPCION = 2;

/**
 * funding.service.ts · `exigirNombre`: nombre de una fuente, un instrumento o una
 * convocatoria, al darla de alta y al corregirla (#277). Hasta el 29-09-2026 era
 * un `3` escrito en el servicio y la pantalla del catálogo no lo decía.
 */
export const MIN_NOMBRE_FINANCIAMIENTO = 3;

/**
 * funding.service.ts · `agregarItem`: el ítem de la checklist de una
 * postulación (#277). La base lo exige también: CHECK
 * `funding_application_item_label` de `0018_financiamiento.sql`
 * (`length(btrim(label)) >= 3`); si uno cambia, el otro tiene que cambiar con
 * una migración.
 */
export const MIN_ETIQUETA_ITEM_POSTULACION = 3;

/*
 * #280 — los que quedaban escritos a mano en cada servicio. Cada uno dice qué
 * CHECK de la base lo respalda, si lo hay: si el número cambia aquí sin una
 * migración, la base rechaza lo que el API dejó pasar.
 */

/**
 * funding.service.ts · `crearPreEvaluacion`: el fundamento de una
 * preevaluación. CHECK `funding_prescreen_fundamento` de
 * `0018_financiamiento.sql` (`>= 20`). Pantalla: FundingPrescreenForm.
 */
export const MIN_FUNDAMENTO_PREEVALUACION = 20;

/**
 * match.service.ts · `proponerCandidato`: por qué una capacidad sirve para un
 * desafío. La base pide 10 (`0014_matching.sql`); el API pide más para que el
 * fundamento diga algo. Pantalla: ChallengeMatching.
 */
export const MIN_FUNDAMENTO_CANDIDATO = 20;

/**
 * match.service.ts · `descartarCandidato`. La base sólo exige que exista
 * (`match_candidate_descarte_con_motivo`). Hasta el 29-09-2026 el API pedía «no
 * vacío» y la pantalla, por su cuenta, 3: dos números para la misma regla. Se
 * alinea el API al 3 que la pantalla ya imponía a todas las personas.
 */
export const MIN_MOTIVO_DESCARTE_CANDIDATO = 3;

/**
 * knowledge.service.ts · razón de publicación (`publicarActivo`) y motivo de
 * retiro (`retirarActivo`). CHECKs de `0020_repositorio_de_conocimiento.sql`
 * (`>= 20`). Pantalla: KnowledgeRepository.
 */
export const MIN_RAZON_ACTIVO = 20;

/**
 * knowledge.service.ts · `registrarAprendizaje`. CHECK
 * `knowledge_lesson_dice_algo` (`>= 10`). Ninguna pantalla lo envía todavía.
 */
export const MIN_APRENDIZAJE = 10;

/**
 * agreement.service.ts · `terminarConvenio`. CHECK de `0017_convenios.sql`
 * (`termination_note >= 10`). Pantalla: AgreementsList, que hasta el
 * 29-09-2026 encendía «Terminar» desde el tercer carácter.
 */
export const MIN_MOTIVO_TERMINO_CONVENIO = 10;

/**
 * oferta.service.ts · `crearCarrera` / `actualizarCarrera`. Pantalla:
 * InternshipsList (pestaña Oferta universitaria, Oleada B1).
 */
export const MIN_NOMBRE_CARRERA = 3;

/**
 * estudiantes.service.ts · `inscribirEstudiante` (`fullName`). OpenAPI
 * `minLength: 2`. Pantalla: InternshipsList (pestaña Estudiantes, B2 · D19).
 */
export const MIN_NOMBRE_ESTUDIANTE = 2;

/**
 * internship.service.ts · `crearOportunidad` (`host_area`). CHECK de
 * `0130_la_oferta_de_practicas_se_declara_por_carrera_y_periodo.sql`
 * (`BETWEEN 2 AND 120`). Pantalla: InternshipsList (B1 · D18).
 */
export const MIN_AREA_EMPRESA_PRACTICA = 2;

/**
 * internship.service.ts · `descartarPostulacion`. Pantalla: InternshipsList,
 * que hasta el 29-09-2026 encendía «Descartar» desde el tercer carácter.
 */
export const MIN_MOTIVO_DESCARTE_POSTULACION = 10;

/**
 * internship.service.ts · `cerrarAsignacion`: cómo terminó la práctica. CHECK
 * de `0019_practicas_y_tesis.sql` (`closing_note >= 10`). Pantalla: InternshipsList
 * (Oleada A), pestaña Asignaciones.
 */
export const MIN_NOTA_CIERRE_PRACTICA = 10;

/**
 * internship.service.ts · `registrarSeguimiento`. CHECK
 * `internship_checkpoint_resumen` (`>= 10`). Pantalla: InternshipsList
 * (Oleada A), pestaña Asignaciones.
 */
export const MIN_RESUMEN_SEGUIMIENTO = 10;

/**
 * meeting.service.ts · `crearAcuerdo`. CHECK `meeting_agreement_descripcion` de
 * `0016_reuniones_y_acuerdos.sql` (`>= 10`). Pantalla: ProjectMeetings.
 */
export const MIN_ACUERDO = 10;

/**
 * meeting.service.ts · `emitirActa`. CHECK `meeting_minutes_contenido`
 * (`>= 10`). Pantalla: ProjectMeetings.
 */
export const MIN_ACTA = 10;

/**
 * meeting.service.ts · `agregarParticipante` sin membresía: su nombre. CHECK de
 * `0016_reuniones_y_acuerdos.sql` (`external_label >= 2`). Ninguna pantalla lo
 * envía todavía.
 */
export const MIN_ETIQUETA_PARTICIPANTE = 2;

/**
 * project.service.ts · `cerrarProyecto`. CHECK de `0012_proyectos.sql`
 * (`closure_note >= 10`). Pantalla: /projects/[id].
 */
export const MIN_NOTA_CIERRE_PROYECTO = 10;

/**
 * indicator.service.ts · `registrarMedicion`: de dónde sale la cifra. CHECK de
 * `0015_indicadores.sql` (`source >= 3`). Pantalla: IndicatorCatalog.
 */
export const MIN_FUENTE_MEDICION = 3;

/*
 * #280, segunda pasada (02-10-2026) — ESPEJOS. Estos dos el API todavía los
 * declara en su propio fichero: la pasada que los trajo aquí sólo tocaba la
 * pantalla. Mientras el API no los importe, `minimos-alineados.test.ts` lee el
 * número de la fuente del API y falla si no es éste. Cuando el API los importe,
 * dejan de ser espejos y pasan a la tabla de CASOS de esa prueba.
 */

/**
 * challenge.service.ts · `MINIMO_DE_MOTIVO`: la nota de «pedir antecedentes» o
 * «declarar inadmisible» (`registrarRevision`) y el motivo del cierre
 * (`cerrarDesafio`). Pantalla: ChallengeLifecycle, que hasta el 02-10-2026
 * llevaba su copia del número y los tres botones encendidos con el campo vacío.
 */
export const MIN_MOTIVO_DESAFIO = 10;

/**
 * platform-admin.controller.ts · nombre legal de una organización, al darla de
 * alta y al corregir su ficha (`legalName.length < 2`). Pantalla:
 * /admin/organizations, que hasta el 02-10-2026 ofrecía el alta desde el primer
 * carácter.
 */
export const MIN_NOMBRE_LEGAL_ORGANIZACION = 2;

/*
 * ─── Máximos (#314, I-31, concilio del 15-10-2026) ─────────────────────────
 *
 * Los mismos dos lados que los mínimos: el servicio rechaza por encima y la
 * pantalla no deja escribir más. Sin tope, un campo de texto libre admite el
 * cuerpo entero de la petición (1 MB), y lo que se guarda en una tabla que no
 * se corrige —una lección aprendida— se queda así para siempre.
 */

/**
 * knowledge.service.ts · `registrarAprendizaje`. Dos mil caracteres son una
 * página: una lección más larga es un informe y va como activo.
 */
export const MAX_APRENDIZAJE = 2000;

/** knowledge.service.ts · `registrarAprendizaje`, el contexto opcional. */
export const MAX_CONTEXTO_APRENDIZAJE = 500;

/**
 * taxonomy.service.ts · `crearNodo`. Una categoría del árbol es un rótulo que
 * se lee en un filtro, no una descripción.
 */
export const MAX_ETIQUETA_TAXONOMIA = 120;
