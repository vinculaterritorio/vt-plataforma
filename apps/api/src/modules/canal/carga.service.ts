/**
 * Servicio de la carga por archivo del canal territorial (#005, US3; T020, T021).
 * Specs: contracts/carga.md (autoridad), spec.md FR-008/FR-009/FR-020/SC-004.
 * DDL: migración 0125 (canal_carga, canal_carga_fila, políticas del nacimiento
 * cruzado) sobre 0124 (alcance canal_validacion) y 0119/0120/0122.
 *
 * ─────────────────────────────────────────────────── POR QUÉ MÓDULO PROPIO
 *
 * Vive en `modules/canal/` y no en `modules/needs/` a propósito, y la decisión
 * es de emplazamiento, no de permiso: la COLA y el ACTO de validar leen y
 * deciden sobre necesidades ajenas, y por eso su servicio es el de needs —
 * actúan SOBRE la entidad need. La carga es otra cosa: su objeto propio es el
 * LOTE (canal_carga + canal_carga_fila), need sólo es donde cada fila válida
 * termina. El parser del archivo (`carga-parser.ts`) tampoco es de needs.
 * Quien decide qué sesión carga es la MISMA autoridad de siempre —el mandato
 * (canal_validador, 0122), exigido por el guard `need.validate`—, y lo que la
 * carga puede ver y escribir lo decide la base, igual que en la validación:
 * ningún filtro por organización se escribe aquí (S-004).
 *
 * ──────────────────────────────────────────── EL ALTA: DUEÑA DE LA FILA, NO
 * ──────────────────────────────────────────────────────────── DE LA SESIÓN
 *
 * El formulario (US1) atribuye el borrador a la organización de la SESIÓN
 * (FR-006). La carga no puede: quien carga es la organización con mandato —la
 * Universidad— y cada fila nace dueña de la ORGANIZACIÓN TERRITORIAL DE LA
 * COMUNA DE LA FILA (FR-006 dice «el organizationId lo fija el servidor», y
 * data-model.md lo concreta: la clave de resolución es
 * `(kind='territorial', comuna_cut)`). Por eso este servicio NO reutiliza
 * `crearNecesidad` —que atribuye por `ctx.organizationId`— sino que inserta
 * con `organization_id` resuelto por fila. El cruce de inquilinos es el mismo
 * problema que la 0124 resolvió para leer y decidir, y se resuelve igual: la
 * transacción declara el alcance `canal_validacion` y la base comprueba —
 * política INSERT `need_nace_por_la_carga_del_canal` (0125): la fila sólo
 * entra si su dueña ES la territorial de su comuna, si la escribe la
 * identidad de la sesión y si nace borrador privado. La regla 2 del contrato
 * (sin territorial para la comuna → fila rechazada) la dice este servicio con
 * su motivo, ANTES de tocar la base: un rechazo del motor saldría como 500,
 * y esto es un dato del archivo.
 *
 * ───────────────────────────────────────────────────── ENSAYO Y APLICADO
 *
 * Ensayo por defecto, `?aplicar=1` escribe (fail-closed: sólo `1`/`true`).
 * En ensayo la regla 4 no escribe el borrador pero sí reporta la fila como
 * `creada` —el informe dice qué SE CREARÍA— y el lote se persiste igual
 * (`ensayo = true`): es lo que permite `GET /imports/:id` después de un
 * ensayo. Las candidatas se evalúan igual en ambos modos (no dependen de
 * escribir). El informe CUADRA siempre: creadas + rechazadas + candidatas =
 * filas (SC-004): cada fila recibe exactamente un veredicto.
 *
 * «No dependen de escribir» tiene una consecuencia que la consulta a la base
 * sola no cumplía (#470): dos filas del MISMO archivo con la misma comuna y el
 * mismo sector. Aplicando, la primera ya está insertada cuando se evalúa la
 * segunda y la base la encuentra; en ensayo no hay nada insertado, y el
 * informe decía `creadas: 400` de un archivo que, aplicado, crea 6. Por eso el
 * servicio recuerda lo que el propio archivo ya creó (o crearía) y lo mira
 * antes que la base, en los dos modos.
 *
 * Y la cola de candidatas (`listarCandidatasDelCanal`) sólo lee lotes
 * APLICADOS: la candidata de un ensayo no tiene nada que fusionar —su fila no
 * se cargó— y, como lo normal es ensayar y después aplicar el mismo archivo,
 * cada candidata real salía dos veces en la cola.
 *
 * Título, tipo de beneficiario y urgencia son obligatorios en el canal
 * (formulario.md; FR-016). Sin la columna, el archivo es 400. Con la columna
 * y la celda vacía o fuera de catálogo, se rechaza esa fila y el resto sigue.
 * El programa, el contexto y el aporte de la comuna siguen opcionales.
 */
import type { Tx } from "@vt/auth";
import { withCanalValidationContext } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { TOPE_DEL_LISTADO } from "../../listado/tope";
import {
  consentimientoVerdadero,
  leerListadoDelCanal,
  type FilaDelListadoDelCanal,
} from "./carga-parser";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** El MISMO 404 que da RLS en la validación del canal, palabra por palabra:
 *  para quien no tiene mandato un lote ajeno es indistinguible de uno
 *  inexistente, y el guard (`need.validate`) ya respondió esto mismo antes. */
const noExiste = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
};

export type ResultadoDeLaFila = "creada" | "rechazada" | "candidata";
export type ResolucionDeLaCandidata = "pendiente" | "fusionada" | "descartada";

export interface ItemDelInformeDeLaCarga {
  numero: number;
  resultado: ResultadoDeLaFila;
  motivo: string | null;
  needId: string | null;
  candidataDe: string | null;
  /** Sólo las candidatas de un lote aplicado: la decisión humana es T024; al
   *  nacer, 'pendiente' (CHECK de la 0125). En las demás filas, y en las
   *  candidatas de un ensayo, `null` (#470). */
  resolucion: ResolucionDeLaCandidata | null;
}

export interface InformeDeLaCarga {
  importId: string;
  ensayo: boolean;
  filas: number;
  creadas: number;
  rechazadas: number;
  candidatas: number;
  items: ItemDelInformeDeLaCarga[];
  /** La fila cruda por número de fila, para persistir `canal_carga_fila.columnas`. */
  crudas: Map<number, Record<string, string>>;
}

/** El resumen del contrato (carga.md): lo que POST responde. */
export const resumirLaCarga = (informe: InformeDeLaCarga) => ({
  importId: informe.importId,
  ensayo: informe.ensayo,
  filas: informe.filas,
  creadas: informe.creadas,
  rechazadas: informe.rechazadas,
  candidatas: informe.candidatas,
});

/* ─────────────────────────────────────────── Los catálogos de la validación
 * (regla 1 del contrato). Mismos vocabularios que el data-model.md (0125). */
const BENEFICIARIOS = ["personas", "familias", "organizaciones", "territorio"] as const;
const URGENCIAS = ["baja", "media", "alta"] as const;
const AMBITOS = ["urbana", "rural", "area_indigena"] as const;
const PROGRAMAS = ["diagnostico_21_comunas", "levantamiento_propio", "otra"] as const;
const VISIBILIDADES_DESEADAS = ["private", "ecosystem", "public"] as const;
const ES_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ES_CUT = /^[0-9]{5}$/;
const TITULO_MAXIMO = 300;

/** El resultado de validar un valor OPCIONAL: no vino (null), vino bien o vino
 *  mal. Es discriminado a propósito: el valor válido puede ser texto, y
 *  confundirlo con el motivo del error rechazaría hasta lo correcto. */
type Opcional<T> = { ok: true; valor: T } | { ok: false; motivo: string } | null;

/** Una columna exigida: vacía es el motivo de la fila; si trae valor, lo juzga `debe`. */
function exigido<T>(
  fila: Record<string, string>,
  columna: string,
  debe: (v: string) => { ok: true; valor: T } | { ok: false; motivo: string },
  falta: string,
): { ok: true; valor: T } | { ok: false; motivo: string } {
  const crudo = (fila[columna] ?? "").trim();
  if (crudo === "") return { ok: false, motivo: falta };
  return debe(crudo);
}

/** Un valor opcional: ausente o vacío → null; si viene, se valida con `debe`. */
function opcional<T>(fila: Record<string, string>, columna: string, debe: (v: string) => { ok: true; valor: T } | { ok: false; motivo: string }): Opcional<T> {
  const crudo = (fila[columna] ?? "").trim();
  if (crudo === "") return null;
  return debe(crudo);
}

/** Contra un catálogo cerrado: el valor o el motivo, con la lista a mano. */
const deCatalogo = (catalogo: readonly string[], que: string) =>
  (v: string): { ok: true; valor: string } | { ok: false; motivo: string } =>
    (catalogo as readonly string[]).includes(v)
      ? { ok: true, valor: v }
      : { ok: false, motivo: `«${v}» no es ${que}: ${catalogo.join(", ")}.` };

const textoLibre = (v: string): { ok: true; valor: string } => ({ ok: true, valor: v });

/** `need.estimated_beneficiaries` es `integer`: una cifra mayor pasaba la fila
 *  en ensayo y, aplicada, tumbaba la carga entera al escribir (#470). Es el
 *  mismo tope que el del formulario (`need.service.ts`). */
const TOPE_DE_PERSONAS_AFECTADAS = 2_147_483_647;

const enteroNoNegativo = (v: string): { ok: true; valor: number } | { ok: false; motivo: string } => {
  if (!/^\d+$/.test(v)) return { ok: false, motivo: "tiene que ser un número entero de cero o más" };
  const n = Number(v);
  if (n > TOPE_DE_PERSONAS_AFECTADAS) return { ok: false, motivo: `no puede pasar de ${TOPE_DE_PERSONAS_AFECTADAS}` };
  return { ok: true, valor: n };
};

const coordenada = (min: number, max: number) =>
  (v: string): { ok: true; valor: number } | { ok: false; motivo: string } => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) {
      return { ok: false, motivo: `tiene que ser un número entre ${min} y ${max}` };
    }
    return { ok: true, valor: n };
  };

interface ComunaDelCatalogo {
  cut: string;
  nombre: string;
  regionCodigo: string;
}

/** Resuelve y valida UNA fila contra catálogo y forma. Devuelve el motivo del
 *  rechazo o la fila ya tipada para el alta. No toca `need`: eso lo decide el
 *  caller tras la deduplicación. */
function validarFila(
  fila: FilaDelListadoDelCanal,
  comunas: ReadonlyMap<string, ComunaDelCatalogo>,
  sectores: ReadonlySet<string>,
): { motivo: string } | { comuna: ComunaDelCatalogo; valores: ValoresDeLaFila } {
  const c = fila.columnas;

  /* Regla 1 (carga.md): comuna/texto/correo/sector ausentes o fuera de
   * catálogo → rechazada con el motivo; el resto del archivo sigue. */
  const cut = (c.communeCut ?? "").trim();
  if (cut === "") return { motivo: "Falta la comuna (communeCut) de la fila." };
  if (!ES_CUT.test(cut)) {
    return { motivo: `La comuna «${cut}» no tiene forma de código territorial: son 5 dígitos (CUT).` };
  }
  const comuna = comunas.get(cut);
  if (!comuna) {
    return { motivo: `La comuna ${cut} no está en el catálogo de comunas.` };
  }

  const region = (c.regionCode ?? "").trim();
  if (region !== "" && region !== comuna.regionCodigo) {
    return {
      motivo: `La comuna ${cut} no pertenece a la región ${region}: pertenece a la ${comuna.regionCodigo}.`,
    };
  }

  const texto = (c.description ?? "").trim();
  if (texto === "") return { motivo: "Falta el texto del problema (description) de la fila." };

  const correo = (c.contactEmail ?? "").trim();
  if (correo === "") return { motivo: "Falta el correo de la organización (contactEmail) de la fila." };
  if (!ES_CORREO.test(correo)) return { motivo: `El correo «${correo}» no tiene forma de correo.` };

  const sector = (c.sectorCode ?? "").trim();
  if (sector === "") return { motivo: "Falta el sector (sectorCode) de la fila." };
  if (!sectores.has(sector)) {
    return { motivo: `El sector «${sector}» no está en el catálogo. Los sectores son: ${[...sectores].join(", ")}.` };
  }

  /* FR-020 aplica también al archivo: sin la declaración la fila no se carga. */
  if (!consentimientoVerdadero(c.consent)) {
    return { motivo: "Falta el consentimiento (consent = verdadero): la declaración de la carga no está aceptada en la fila." };
  }

  const titulo = (c.title ?? "").trim();
  if (titulo === "") return { motivo: "Falta el título (title) de la fila." };
  if (titulo.length > TITULO_MAXIMO) {
    return { motivo: `El título no puede pasar de ${TITULO_MAXIMO} caracteres (mide ${titulo.length}).` };
  }

  /* FR-016: las dos son del formulario. Vacío rechaza la fila; fuera de
   * catálogo también. La ausencia de la columna ya la cortó el archivo. */
  const beneficiario = exigido(
    c,
    "beneficiaryKind",
    deCatalogo(BENEFICIARIOS, "un tipo de beneficiario"),
    "Falta el tipo de beneficiario (beneficiaryKind) de la fila.",
  );
  if (!beneficiario.ok) {
    return {
      motivo: beneficiario.motivo.startsWith("Falta")
        ? beneficiario.motivo
        : `El tipo de beneficiario ${beneficiario.motivo}`,
    };
  }

  const urgencia = exigido(
    c,
    "urgency",
    deCatalogo(URGENCIAS, "una urgencia"),
    "Falta la urgencia (urgency) de la fila.",
  );
  if (!urgencia.ok) {
    return {
      motivo: urgencia.motivo.startsWith("Falta") ? urgencia.motivo : `La urgencia ${urgencia.motivo}`,
    };
  }

  const ambito = opcional(c, "areaKind", deCatalogo(AMBITOS, "un ámbito"));
  if (ambito && !ambito.ok) return { motivo: `El ámbito ${ambito.motivo}` };

  const programa = opcional(c, "collectionProgram", deCatalogo(PROGRAMAS, "un programa de levantamiento"));
  if (programa && !programa.ok) return { motivo: `El programa de levantamiento ${programa.motivo}` };

  const deseo = opcional(c, "desiredVisibility", deCatalogo(VISIBILIDADES_DESEADAS, "una visibilidad"));
  if (deseo && !deseo.ok) return { motivo: `La visibilidad deseada ${deseo.motivo}` };

  const estimacion = opcional(c, "estimatedBeneficiaries", enteroNoNegativo);
  if (estimacion && !estimacion.ok) return { motivo: `La cantidad de personas afectadas ${estimacion.motivo}.` };

  /* El punto describe el LUGAR, no a una persona (FR-015): ambas coordenadas
   * juntas o ninguna, y en rango geográfico válido (mismo CHECK de la 0125). */
  const lat = opcional(c, "geoLat", coordenada(-90, 90));
  if (lat && !lat.ok) return { motivo: `La latitud ${lat.motivo}.` };
  const lng = opcional(c, "geoLng", coordenada(-180, 180));
  if (lng && !lng.ok) return { motivo: `La longitud ${lng.motivo}.` };
  if ((lat?.ok ? 1 : 0) !== (lng?.ok ? 1 : 0)) {
    return { motivo: "El punto geográfico pide latitud y longitud juntas, o ninguna de las dos." };
  }

  return {
    comuna,
    valores: {
      titulo,
      texto,
      correo,
      sector,
      deseo: deseo?.ok ? deseo.valor : null,
      estimacion: estimacion?.ok ? estimacion.valor : null,
      beneficiario: beneficiario?.ok ? beneficiario.valor : null,
      urgencia: urgencia?.ok ? urgencia.valor : null,
      ambito: ambito?.ok ? ambito.valor : null,
      programa: programa?.ok ? programa.valor : null,
      localidad: opcional(c, "localityLabel", textoLibre)?.ok ? (c.localityLabel ?? "").trim() : null,
      contexto: opcional(c, "contextNote", textoLibre)?.ok ? (c.contextNote ?? "").trim() : null,
      contraparte: opcional(c, "counterpartOffer", textoLibre)?.ok ? (c.counterpartOffer ?? "").trim() : null,
      geoLat: lat?.ok ? lat.valor : null,
      geoLng: lng?.ok ? lng.valor : null,
    },
  };
}

interface ValoresDeLaFila {
  titulo: string;
  texto: string;
  correo: string;
  sector: string;
  deseo: string | null;
  estimacion: number | null;
  beneficiario: string | null;
  urgencia: string | null;
  ambito: string | null;
  programa: string | null;
  localidad: string | null;
  contexto: string | null;
  contraparte: string | null;
  geoLat: number | null;
  geoLng: number | null;
}

/** Una organización territorial por comuna del archivo, con su ambigüedad:
 *  más de una territorial para una comuna es un dato a corregir, no algo que
 *  se resuelva eligiendo una en silencio (la atribución es la regla del canal). */
interface TerritorialPorComuna {
  id: string;
  cuantas: number;
}

/**
 * La carga (T020): lee, juzga fila a fila y —sólo con `aplicar`— escribe los
 * borradores. El informe se persiste en canal_carga + canal_carga_fila en
 * AMBOS modos, dentro del alcance `canal_validacion` (0124): la base decide
 * qué se ve y quién escribe, este servicio no filtra por organización (S-004).
 */
export const importarDelCanal = async (
  tx: Tx,
  ctx: RequestContext,
  csv: string,
  aplicar: boolean,
): Promise<InformeDeLaCarga> => {
  const lectura = leerListadoDelCanal(csv);
  /* El CSV no parsea (vacío, cabecera que no es la plantilla, tope de filas):
   * 400 que dice el motivo —informa, no corta en silencio (carga.md). */
  if (lectura.problemas.length > 0) {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, lectura.problemas.join(" "));
  }
  if (lectura.filas.length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "El archivo está vacío: trae la cabecera pero ninguna fila de datos.",
    );
  }

  return withCanalValidationContext(tx, ctx, async (t) => {
    const comunas = new Map<string, ComunaDelCatalogo>(
      rows(
        await t.query(`SELECT cut, nombre, region_codigo AS region FROM comuna`),
      ).map((fila) => [String(fila.cut), { cut: String(fila.cut), nombre: String(fila.nombre), regionCodigo: String(fila.region) }]),
    );
    const sectores = new Set<string>(rows(await t.query(`SELECT code FROM need_sector`)).map((fila) => String(fila.code)));

    /* Las territoriales de las comunas que el archivo nombra, UNA consulta. */
    const cuts = [...new Set(lectura.filas.map((f) => (f.columnas.communeCut ?? "").trim()).filter((c) => ES_CUT.test(c)))];
    const territoriales = new Map<string, TerritorialPorComuna>();
    for (const fila of rows(
      await t.query(
        `SELECT comuna_cut AS cut, count(*)::int AS cuantas, (array_agg(id ORDER BY id))[1] AS id
           FROM organization
          WHERE kind = 'territorial' AND comuna_cut = ANY($1::text[])
          GROUP BY comuna_cut`,
        [cuts],
      ),
    )) {
      territoriales.set(String(fila.cut), { id: String(fila.id), cuantas: Number(fila.cuantas) });
    }

    const lote = rows(
      await t.query(
        `INSERT INTO canal_carga (validador_org_id, subida_por, ensayo)
         VALUES ($1, $2, $3) RETURNING id`,
        [ctx.organizationId ?? "", ctx.identityId, !aplicar],
      ),
    )[0] as { id: string } | undefined;
    if (!lote) throw new DomainError(ErrorCodes.CONFLICT, "El lote de la carga no pudo crearse.");
    const importId = String(lote.id);

    const items: ItemDelInformeDeLaCarga[] = [];
    const crudas = new Map<number, Record<string, string>>();
    /* Lo que este archivo ya creó —o crearía, en ensayo— por organización,
     * comuna y sector: la regla 3 dentro del mismo archivo (#470). */
    const previstas = new Map<string, { numero: number; needId: string | null }>();

    for (const fila of lectura.filas) {
      crudas.set(fila.numero, fila.columnas);
      const valida = validarFila(fila, comunas, sectores);
      if ("motivo" in valida) {
        items.push({ numero: fila.numero, resultado: "rechazada", motivo: valida.motivo, needId: null, candidataDe: null, resolucion: null });
        continue;
      }

      /* Regla 2 (carga.md): sin organización territorial para la comuna de la
       * fila no se crea nada —el alta de organizaciones es previa al canal
       * (research R7), el canal jamás crea organizaciones. */
      const territorial = territoriales.get(valida.comuna.cut);
      if (!territorial) {
        items.push({
          numero: fila.numero,
          resultado: "rechazada",
          motivo: `No hay una organización territorial para la comuna ${valida.comuna.cut} (${valida.comuna.nombre}): el alta de organizaciones es previa al canal.`,
          needId: null,
          candidataDe: null,
          resolucion: null,
        });
        continue;
      }
      if (territorial.cuantas > 1) {
        items.push({
          numero: fila.numero,
          resultado: "rechazada",
          motivo: `Hay más de una organización territorial para la comuna ${valida.comuna.cut} (${valida.comuna.nombre}): consolídala antes de cargar.`,
          needId: null,
          candidataDe: null,
          resolucion: null,
        });
        continue;
      }

      /* Regla 3 (Q3=A): misma comuna y mismo sector que un borrador del canal
       * de ESA organización → candidata, sin crear el segundo borrador. No hay
       * umbral de parecido: decide una persona (T024), no un número.
       *
       * Primero lo que el propio archivo ya creó o crearía (#470): así el
       * veredicto no depende de haber escrito. En ensayo no hay borrador que
       * nombrar y `candidata_de` queda vacío; el motivo dice de qué fila. */
      const clave = `${territorial.id}|${valida.comuna.cut}|${valida.valores.sector}`;
      const prevista = previstas.get(clave);
      if (prevista) {
        items.push({
          numero: fila.numero,
          resultado: "candidata",
          motivo: `Misma comuna y sector que la fila ${prevista.numero} de este archivo.`,
          needId: null,
          candidataDe: prevista.needId,
          resolucion: null,
        });
        continue;
      }
      const existente = rows(
        await t.query(
          `SELECT id FROM need
            WHERE organization_id = $1 AND commune_cut = $2 AND sector_code = $3
              AND status = 'draft' AND origin IN ('canal_formulario', 'canal_archivo')
            ORDER BY created_at ASC, id ASC LIMIT 1`,
          [territorial.id, valida.comuna.cut, valida.valores.sector],
        ),
      )[0] as { id: string } | undefined;
      if (existente) {
        items.push({
          numero: fila.numero,
          resultado: "candidata",
          motivo: null,
          needId: null,
          candidataDe: String(existente.id),
          resolucion: null,
        });
        continue;
      }

      /* Regla 4: el borrador nace de la territorial de la comuna de la fila,
       * privado, con el texto verbatim (FR-002/SC-002). En ensayo no se
       * escribe: la fila queda `creada` y need_id vacío (reporta qué se
       * crearía). */
      let needId: string | null = null;
      if (aplicar) {
        const creada = rows(
          await t.query(
            `INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut,
                               origin, desired_visibility, sector_code, contact_email, estimated_beneficiaries,
                               area_kind, locality_label, geo_lat, geo_lng, beneficiary_kind, urgency,
                               collection_program, context_note, counterpart_offer)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'canal_archivo',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
             RETURNING id`,
            [
              territorial.id,
              ctx.identityId,
              valida.valores.titulo,
              valida.valores.texto,
              valida.valores.texto, // original_text: el texto de la fila, tal cual
              valida.comuna.nombre,
              valida.comuna.cut,
              valida.valores.deseo,
              valida.valores.sector,
              valida.valores.correo,
              valida.valores.estimacion,
              valida.valores.ambito,
              valida.valores.localidad,
              valida.valores.geoLat,
              valida.valores.geoLng,
              valida.valores.beneficiario,
              valida.valores.urgencia,
              valida.valores.programa,
              valida.valores.contexto,
              valida.valores.contraparte,
            ],
          ),
        )[0] as { id: string } | undefined;
        if (!creada) throw new DomainError(ErrorCodes.CONFLICT, "El borrador de la fila no pudo crearse.");
        needId = String(creada.id);

        /* La constancia cae en el historial de la DUEÑA (0125, mismo reparto
         * que 0081/0124): es ella quien lee qué pasó con su borrador. Detalle
         * cerrado: sólo identificadores, nunca texto libre ni PII. */
        await t.query(
          `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
           VALUES ($1, $2, 'NeedCreated', 'need', $3, false, $4::jsonb, $5)`,
          [territorial.id, ctx.identityId, needId, JSON.stringify({ subjectId: needId }), ctx.correlationId ?? ""],
        );
      }

      previstas.set(clave, { numero: fila.numero, needId });
      items.push({ numero: fila.numero, resultado: "creada", motivo: null, needId, candidataDe: null, resolucion: null });
    }

    /* El informe fila a fila se persiste en ambos modos: es lo que después
     * sirve GET /imports/:id, también para un ensayo. */
    for (const item of items) {
      await t.query(
        `INSERT INTO canal_carga_fila (carga_id, numero_fila, columnas, resultado, motivo, need_id, candidata_de)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)`,
        [importId, item.numero, JSON.stringify(crudas.get(item.numero) ?? {}), item.resultado, item.motivo, item.needId, item.candidataDe],
      );
    }

    return {
      importId,
      ensayo: !aplicar,
      filas: items.length,
      creadas: items.filter((i) => i.resultado === "creada").length,
      rechazadas: items.filter((i) => i.resultado === "rechazada").length,
      candidatas: items.filter((i) => i.resultado === "candidata").length,
      items,
      crudas,
    };
  });
};

/**
 * El reporte persistente (T021): el lote con su informe fila a fila. Sólo lo
 * lee quien tiene mandato, con el alcance declarado (0125): para los demás el
 * lote no existe y la respuesta es el MISMO 404 —indistinguible—.
 */
export const obtenerInformeDeLaCarga = async (tx: Tx, ctx: RequestContext, id: string): Promise<InformeDeLaCarga> =>
  withCanalValidationContext(tx, ctx, async (t) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) noExiste();
    const lote = rows(
      await t.query(
        `SELECT id, ensayo FROM canal_carga WHERE id = $1`,
        [id],
      ),
    )[0] as { id: string; ensayo: boolean } | undefined;
    if (!lote) noExiste();

    const filas = rows(
      await t.query(
        `SELECT numero_fila, resultado, motivo, need_id, candidata_de, resolucion
           FROM canal_carga_fila WHERE carga_id = $1 ORDER BY numero_fila ASC`,
        [id],
      ),
    );

    /* La columna nace 'pendiente' en TODAS las filas (0125). Sólo la candidata
     * de un lote aplicado tiene algo que resolver; de las demás —creadas,
     * rechazadas, y las candidatas de un ensayo (#470)— el informe no dice
     * «pendiente» de lo que nadie puede resolver. */
    const seResuelve = (resultado: ResultadoDeLaFila) => resultado === "candidata" && !lote!.ensayo;
    const items: ItemDelInformeDeLaCarga[] = filas.map((fila) => {
      const resultado = String(fila.resultado) as ResultadoDeLaFila;
      return {
        numero: Number(fila.numero_fila),
        resultado,
        motivo: (fila.motivo as string | null) ?? null,
        needId: (fila.need_id as string | null) ?? null,
        candidataDe: (fila.candidata_de as string | null) ?? null,
        resolucion: seResuelve(resultado) ? ((fila.resolucion as ResolucionDeLaCandidata | null) ?? null) : null,
      };
    });

    return {
      importId: String(lote!.id),
      ensayo: Boolean(lote!.ensayo),
      filas: items.length,
      creadas: items.filter((i) => i.resultado === "creada").length,
      rechazadas: items.filter((i) => i.resultado === "rechazada").length,
      candidatas: items.filter((i) => i.resultado === "candidata").length,
      items,
      crudas: new Map(),
    };
  });

/* ─────────────────────────────────────────── #005, US3 (T024): las candidatas
 * a fusionar. Una fila del archivo que chocó en comuna y sector con un
 * borrador existente (Q3=A, la carga la dejó `candidata` con `candidata_de`
 * puesto) espera la decisión humana: `fusionar` la vincula, `descartar` la
 * cierra. NADA se copia ni se borra en ninguna de las dos: la fusión es un
 * acto sobre LA FILA DEL LOTE, y enriquecer el borrador existente queda para
 * el camino ordinario de edición (candidatas.md).
 *
 * EL IDENTIFICADOR es el de la fila (`canal_carga_fila.id`), no uno propio:
 * la candidata ES la fila del lote, y su vínculo al borrador ya es
 * `candidata_de`. Un identificador nuevo añadiría una tercera clave que nadie
 * tiene a mano; el de la fila es el que el informe y la pantalla ya manejan.
 *
 * QUIÉN puede leer y resolver lo decide la base, como siempre (S-004): la RLS
 * de la 0125 (`canal_carga_fila_vive_con_su_lote`, FOR ALL) exige el alcance
 * `canal_validacion` declarado y el mandato vigente (0124), y el disparador de
 * la 0126 cierra el acto a su evidencia: la fila no se reescribe, la
 * resolución se decide una sola vez y queda a nombre de la sesión. Este
 * servicio no filtra por organización ni reinventa esas reglas: lectura →
 * existencia; escritura → candado con la condición en el WHERE (la carrera la
 * convierte en 409, como en `validarBorradorDelCanal`).
 */

/** El borrador existente con el que chocó la fila: lo que el contrato pide
 *  (título, sector, comuna y fecha) para comparar a la vista. */
export interface BorradorDeLaCandidata {
  id: string;
  title: string;
  sectorCode: string | null;
  communeCut: string | null;
  communeName: string | null;
  createdAt: string;
}

/** El lote del que vino la candidata: de qué carga se está decidiendo. */
export interface LoteDeLaCandidata {
  importId: string;
  createdAt: string;
  ensayo: boolean;
}

export interface CandidataDelCanal {
  /** El identificador de la candidata es el de su fila en el lote. */
  id: string;
  nroFila: number;
  /** La fila cruda tal cual vino en el archivo (columnas del formulario). */
  columnas: Record<string, unknown>;
  /** El borrador existente con el que chocó (misma comuna + mismo sector);
   *  `null` si dejó de ser visible para el mandato (convertida), que no lo
   *  bloquea: la decisión es sobre la fila, no sobre el borrador. */
  candidataDe: BorradorDeLaCandidata | null;
  lote: LoteDeLaCandidata;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El SELECT con el contexto completo: fila + lote + borrador existente. */
const CONSULTA_DE_CANDIDATA = `SELECT f.id, f.numero_fila, f.columnas,
       f.candidata_de,
       c.id AS lote_id, c.created_at AS lote_created_at, c.ensayo AS lote_ensayo,
       n.id AS borrador_id, n.title AS borrador_title, n.sector_code AS borrador_sector,
       n.commune_cut AS borrador_commune_cut, com.nombre AS borrador_commune_name,
       n.created_at AS borrador_created_at
  FROM canal_carga_fila f
  JOIN canal_carga c ON c.id = f.carga_id
  LEFT JOIN need n ON n.id = f.candidata_de
  LEFT JOIN comuna com ON com.cut = n.commune_cut`;

type FilaDeCandidata = Row & {
  candidata_de: string | null;
  lote_id: string;
  lote_created_at: string;
  lote_ensayo: boolean;
  borrador_id: string | null;
};

/** La fila de la base → candidata del contrato. `columnas` llega parseada
 *  (jsonb); una fila cruda corrupta no rompe la lista entera. */
const comoCandidata = (fila: Row): CandidataDelCanal => {
  const f = fila as FilaDeCandidata;
  let columnas: Record<string, unknown>;
  try {
    columnas = (typeof f.columnas === "string" ? JSON.parse(f.columnas) : (f.columnas as Record<string, unknown>)) ?? {};
  } catch {
    columnas = {};
  }
  return {
    id: String(f.id),
    nroFila: Number(f.numero_fila),
    columnas,
    candidataDe:
      f.borrador_id != null
        ? {
            id: String(f.borrador_id),
            title: String(fila.borrador_title ?? ""),
            sectorCode: (fila.borrador_sector as string | null) ?? null,
            communeCut: f.borrador_commune_cut != null ? String(f.borrador_commune_cut) : null,
            communeName: (fila.borrador_commune_name as string | null) ?? null,
            createdAt: String(fila.borrador_created_at ?? ""),
          }
        : null,
    lote: {
      importId: String(f.lote_id),
      createdAt: String(f.lote_created_at),
      ensayo: Boolean(f.lote_ensayo),
    },
  };
};

/**
 * La cola de candidatas pendientes (T024). FIFO: del lote más viejo al más
 * nuevo y por número de fila dentro del lote. Sólo para quien tiene mandato,
 * con el alcance declarado (0124/0125): para los demás, 404 indistinguible
 * (el guard `need.validate` ya lo respondió antes de llegar aquí).
 *
 * Sólo lotes aplicados (#470): la candidata de un ensayo se lee en su informe
 * (`GET /imports/:id`), no se resuelve —su fila no se cargó—.
 */
export const listarCandidatasDelCanal = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<{ items: CandidataDelCanal[]; total: number }> =>
  withCanalValidationContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `${CONSULTA_DE_CANDIDATA}
          WHERE f.resultado = 'candidata' AND f.resolucion = 'pendiente' AND NOT c.ensayo
          ORDER BY c.created_at ASC, f.numero_fila ASC
          LIMIT ${TOPE_DEL_LISTADO}`,
      ),
    );
    const total = rows(
      await t.query(
        `SELECT count(*)::text AS n
           FROM canal_carga_fila f
           JOIN canal_carga c ON c.id = f.carga_id
          WHERE f.resultado = 'candidata' AND f.resolucion = 'pendiente' AND NOT c.ensayo`,
      ),
    )[0] as { n: string } | undefined;
    return { items: filas.map(comoCandidata), total: Number(total?.n ?? 0) };
  });

const RESOLUCIONES_DE_LA_CANDIDATA = new Set(["fusionar", "descartar"]);
const ESTADO_POR_RESOLUCION = { fusionar: "fusionada", descartar: "descartada" } as const;

/**
 * El acto de resolver (T024). `fusionar` deja la candidata `fusionada`
 * vinculada a `candidata_de` (que ya existía: nada se copia ni se borra);
 * `descartar` la deja `descartada`. 404 indistinguible para quien no tiene
 * mandato o para una candidata que no existe (FR-010); 409 si otra persona la
 * resolvió entre la lectura y el envío; 400 con `resolucion` desconocida.
 */
export const resolverCandidataDelCanal = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { resolucion?: unknown },
): Promise<CandidataDelCanal> => {
  // La acción se valida antes de tocar la base: su vocabulario es público
  // (el contrato) y un cuerpo mal formado es un 400 del cliente.
  const pedida = typeof input?.resolucion === "string" ? input.resolucion.trim() : "";
  if (!RESOLUCIONES_DE_LA_CANDIDATA.has(pedida)) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La resolución no existe. Usa fusionar o descartar.",
      [{ field: "resolucion" }],
    );
  }

  return withCanalValidationContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    /*
     * Primero la LECTURA, sin candado: decide la existencia (404 — lo que la
     * política SELECT no deja ver responde como si no existiera) y, sobre lo
     * visible, si aún está pendiente (409 si ya fue resuelta). El candado va
     * DESPUÉS, con la resolución en el WHERE: exige que la política UPDATE de
     * la 0125 pase (mandato + alcance) y el re-check convierte la carrera —
     * otra sesión del mandato resolvió entre la lectura y el envío— en 409.
     */
    // La de un ensayo no está en la cola (#470): responde como inexistente.
    const visible = rows(
      await t.query(
        `SELECT f.id, f.resolucion
           FROM canal_carga_fila f
           JOIN canal_carga c ON c.id = f.carga_id
          WHERE f.id = $1 AND f.resultado = 'candidata' AND NOT c.ensayo`,
        [id],
      ),
    )[0] as { id: string; resolucion: ResolucionDeLaCandidata } | undefined;
    if (!visible) noExiste();
    if (visible!.resolucion !== "pendiente") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esta candidata ya fue resuelta. Recarga la lista y vuelve a intentarlo.",
      );
    }

    const movida = rows(
      await t.query(
        `UPDATE canal_carga_fila
            SET resolucion = $2, resuelta_por = $3, resuelta_en = now()
          WHERE id = $1 AND resultado = 'candidata' AND resolucion = 'pendiente'
          RETURNING id`,
        [id, ESTADO_POR_RESOLUCION[pedida as "fusionar" | "descartar"], ctx.identityId],
      ),
    )[0] as { id: string } | undefined;
    if (!movida) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esta candidata ya fue resuelta. Recarga la lista y vuelve a intentarlo.",
      );
    }

    const fila = rows(await t.query(`${CONSULTA_DE_CANDIDATA} WHERE f.id = $1`, [id]))[0];
    if (!fila) throw new DomainError(ErrorCodes.CONFLICT, "La candidata resuelta no pudo leerse.");
    return comoCandidata(fila);
  });
};
