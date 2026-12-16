/**
 * Borrador de informe con IA — M07 Oleada B, fase B4 (D23).
 *
 * Persistencia y contexto sin identidades. La orquestación del agente (AI-06)
 * vive en el controlador: ADR-001 prohíbe que internships importe el módulo ai.
 * Nunca pone nota ni firma. Exige revisión humana antes de firmar.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { ES_UUID } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};
const noEncontrado = (q: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${q} no existe o no está disponible.`);
};

/**
 * Quita posibles nombres propios gruesos y deja sólo el texto operativo.
 * Sin cuantificadores anidados (security/detect-unsafe-regex).
 */
const esPalabraPropia = (t: string): boolean =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{1,40}$/.test(t);

export const sinIdentidades = (texto: string): string => {
  const tokens = texto.split(/(\s+)/);
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i] ?? "";
    if (!esPalabraPropia(t)) {
      out.push(t);
      i += 1;
      continue;
    }
    // Secuencia de 2+ palabras capitalizadas → [persona]
    let j = i + 1;
    let propias = 1;
    while (j < tokens.length) {
      const sep = tokens[j] ?? "";
      const next = tokens[j + 1] ?? "";
      if (!/^\s+$/.test(sep) || !esPalabraPropia(next)) break;
      propias += 1;
      j += 2;
    }
    if (propias >= 2) {
      out.push("[persona]");
      i = j;
    } else {
      out.push(t);
      i += 1;
    }
  }
  return out
    .join("")
    .replace(/\b(UnACh|UBB|Agricola|Agrícola|Universidad|Empresa)\b/gi, "[organización]")
    .trim();
};

/** Última descripción enviada al modelo (sólo suites: VT_ARNES_DE_PRUEBAS). */
let ultimoContextoAlModelo: string | null = null;
export const ultimoContextoAlModeloEnPrueba = (): string | null => ultimoContextoAlModelo;
/** Guarda el último contexto (sin identidades) para que las suites lo midan. */
export const registrarContextoAlModeloEnPrueba = (texto: string): void => {
  ultimoContextoAlModelo = texto;
};

export type BorradorPorSeccion = {
  code: string;
  title: string;
  draft: string;
};

export type NombresDelTenant = {
  /** Nombre de la persona en práctica, ya visible en pantalla. */
  persona: string;
  /** Nombre de la organización del contexto (tenant), ya visible en pantalla. */
  organizacion: string;
};

export type ContextoBorrador = {
  assignmentId: string;
  templateId: string;
  periodLabel: string;
  secciones: { code: string; title: string }[];
  description: string;
  /** Seguimientos ya sin identidades, una línea por hecho. */
  resumenSeguimientos: string;
  /** Nombres del tenant para rematerializar marcadores tras la respuesta. */
  nombres: NombresDelTenant;
};

/**
 * True si el texto es el prompt al modelo (o un eco suyo), no prosa de sección.
 * La UI nunca debe mostrar esto como «propuesta».
 */
export const parecePromptDeBorrador = (texto: string): boolean => {
  const t = String(texto ?? "").trim();
  if (!t) return false;
  if (/Secciones pedidas/i.test(t)) return true;
  if (/Seguimientos \(sin nombres\)/i.test(t)) return true;
  return false;
};

/**
 * Sustituye marcadores de anonimización por los nombres que la persona ya ve
 * en su tenant. No envía esos nombres al proveedor: sólo actúa después de la
 * respuesta. Función única compartida (API); el front no duplica el filtro.
 */
export const rematerializarMarcadores = (
  texto: string,
  nombres: NombresDelTenant,
): string => {
  const persona = String(nombres.persona ?? "").trim() || "quien realiza la práctica";
  const organizacion =
    String(nombres.organizacion ?? "").trim() || "la organización de acogida";
  return String(texto ?? "")
    .replace(/\[persona\]/gi, persona)
    .replace(/\[organizaci[oó]n\]/gi, organizacion);
};

/**
 * Un borrador usable es prosa que la persona puede revisar y firmar:
 * sin corchetes de anonimización pendientes, sin fechas ISO, sin meta-instrucciones.
 * Llamar después de `rematerializarMarcadores` cuando el modelo devolvió marcadores.
 */
export const esBorradorUsable = (texto: string): boolean => {
  const t = String(texto ?? "").trim();
  if (t.length < 20) return false;
  if (parecePromptDeBorrador(t)) return false;
  if (t.includes("[") || t.includes("]")) return false;
  if (/sin datos personales/i.test(t)) return false;
  if (/\d{4}-\d{2}-\d{2}/.test(t)) return false;
  // Instrucciones al redactor dentro del contenido propuesto.
  if (
    /completa (el matiz|y corrige|esta sección)|indica aquí|antes de firmar|la asistencia no asigna/i.test(
      t,
    )
  ) {
    return false;
  }
  return true;
};

const MENSAJE_PROPUESTA_NO_USABLE =
  "No se pudo generar una propuesta usable. Puedes redactar el informe a mano.";

/**
 * Une sugerencias del modelo con las secciones.
 * Primero rematerializa marcadores con nombres del tenant; luego exige prosa usable.
 * Si falta alguna, es el prompt, o el texto no es prosa usable → error
 * (nunca se inventa un relleno para producción).
 */
export const mapearSugerenciasABorradores = (
  secciones: { code: string; title: string }[],
  suggestions: { text?: string | null }[],
  _resumenSeguimientos?: string,
  nombres: NombresDelTenant = { persona: "", organizacion: "" },
): BorradorPorSeccion[] => {
  if (!secciones.length) {
    throw new DomainError(ErrorCodes.AI_PROVIDER_UNAVAILABLE, MENSAJE_PROPUESTA_NO_USABLE);
  }
  const drafts: BorradorPorSeccion[] = [];
  for (let i = 0; i < secciones.length; i += 1) {
    const s = secciones[i]!;
    // Anonimización sólo hacia el modelo; al volver, nombres del tenant.
    const draft = rematerializarMarcadores(
      String(suggestions[i]?.text ?? "").trim(),
      nombres,
    );
    if (!esBorradorUsable(draft)) {
      throw new DomainError(ErrorCodes.AI_PROVIDER_UNAVAILABLE, MENSAJE_PROPUESTA_NO_USABLE);
    }
    drafts.push({ code: s.code, title: s.title, draft });
  }
  return drafts;
};

/** Lee asignación, plantilla y seguimientos; arma el texto sin identidades. */
export const prepararContextoBorrador = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
  input: { templateId?: string; periodLabel?: string } = {},
): Promise<ContextoBorrador> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(assignmentId)) validacion("El id de la asignación no es válido.");

    const asg = rows(
      await t.query(
        `SELECT asg.id, asg.status,
                p.full_name AS applicant_name,
                org.legal_name AS organization_name
           FROM internship_assignment asg
           JOIN internship_application a ON a.id = asg.application_id
           JOIN person p ON p.id = a.applicant_person_id
           JOIN organization org ON org.id = $2
          WHERE asg.id = $1`,
        [assignmentId, ctx.organizationId],
      ),
    )[0];
    if (!asg) return noEncontrado("Esa asignación");
    if (String(asg.status) !== "en_curso") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "El borrador con IA se pide mientras la práctica está en curso.",
      );
    }
    const nombres: NombresDelTenant = {
      persona: String(asg.applicant_name ?? "").trim(),
      organizacion: String(asg.organization_name ?? "").trim(),
    };

    const templateId = String(input.templateId ?? "");
    if (!ES_UUID.test(templateId)) {
      validacion("Falta la plantilla vigente para el borrador.");
    }
    const plantilla = rows(
      await t.query(
        `SELECT id, sections, status, audience
           FROM internship_report_template WHERE id = $1`,
        [templateId],
      ),
    )[0];
    if (!plantilla || String(plantilla.status) !== "vigente") {
      return noEncontrado("Esa plantilla");
    }

    const checkpoints = rows(
      await t.query(
        `SELECT kind, summary, score, occurred_on
           FROM internship_checkpoint
          WHERE assignment_id = $1
          ORDER BY occurred_on`,
        [assignmentId],
      ),
    );
    if (!checkpoints.length) {
      validacion(
        "No hay seguimientos todavía. Registra al menos uno antes de pedir un borrador a la IA.",
      );
    }

    const seccionesRaw = Array.isArray(plantilla.sections)
      ? (plantilla.sections as { code?: string; title?: string }[])
      : [];
    if (!seccionesRaw.length) validacion("La plantilla no tiene secciones.");

    const secciones = seccionesRaw.map((s, i) => ({
      code: String(s.code ?? `sec-${i + 1}`),
      title: String(s.title ?? s.code ?? `sec-${i + 1}`),
    }));

    const resumenSeguimientos = checkpoints
      .map((c) => {
        const dia =
          c.occurred_on instanceof Date
            ? c.occurred_on.toISOString().slice(0, 10)
            : String(c.occurred_on).slice(0, 10);
        return `${dia} · ${c.kind}: ${sinIdentidades(String(c.summary ?? ""))}`;
      })
      .join("\n");

    // El prompt al modelo incluye códigos de sección; la UI nunca los muestra
    // (mapearSugerenciasABorradores rechaza ecos del prompt; el mock entrega prosa).
    const titulos = secciones.map((s) => `- ${s.code}: ${s.title}`).join("\n");
    const description = `Secciones pedidas:\n${titulos}\n\nSeguimientos (sin nombres):\n${resumenSeguimientos}`;
    registrarContextoAlModeloEnPrueba(description);

    return {
      assignmentId,
      templateId,
      periodLabel: String(input.periodLabel ?? "final").trim() || "final",
      secciones,
      description,
      resumenSeguimientos,
      nombres,
    };
  });

/** Persiste el borrador asistido (sin nota ni firma). */
export const persistirBorradorAsistido = async (
  tx: Tx,
  ctx: RequestContext,
  args: {
    assignmentId: string;
    templateId: string;
    periodLabel: string;
    content: Record<string, string>;
    drafts: BorradorPorSeccion[];
    aiInteractionId: string | null;
    provider: string;
    model: string;
  },
): Promise<{ report: Row; sections: BorradorPorSeccion[]; provider: string; model: string }> =>
  withTenantContext(tx, ctx, async (t) => {
    const existente = rows(
      await t.query(
        `SELECT id FROM internship_report
          WHERE assignment_id = $1 AND template_id = $2 AND period_label = $3
            AND author_organization_id = $4 AND status = 'borrador'`,
        [args.assignmentId, args.templateId, args.periodLabel, ctx.organizationId],
      ),
    )[0];

    let report: Row;
    if (existente) {
      report = rows(
        await t.query(
          `UPDATE internship_report
              SET content = $2::jsonb,
                  ai_assisted = true,
                  ai_interaction_id = $3,
                  human_reviewed = false,
                  updated_at = now()
            WHERE id = $1
            RETURNING *`,
          [existente.id, JSON.stringify(args.content), args.aiInteractionId],
        ),
      )[0]!;
    } else {
      report = rows(
        await t.query(
          `INSERT INTO internship_report
             (assignment_id, template_id, author_organization_id, period_label,
              content, ai_assisted, ai_interaction_id, human_reviewed, created_by)
           VALUES ($1, $2, $3, $4, $5::jsonb, true, $6, false, $7)
           RETURNING *`,
          [
            args.assignmentId,
            args.templateId,
            ctx.organizationId,
            args.periodLabel,
            JSON.stringify(args.content),
            args.aiInteractionId,
            ctx.identityId,
          ],
        ),
      )[0]!;
    }

    return {
      report,
      sections: args.drafts,
      provider: args.provider,
      model: args.model,
    };
  });
