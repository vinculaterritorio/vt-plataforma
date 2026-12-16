/**
 * Borrador de informe con IA — M07 Oleada B, fase B4 (D23).
 *
 * Sólo propone texto por sección. Nunca pone nota ni firma. Exige revisión
 * humana antes de firmar (columna human_reviewed + CHECK de 0134). No envía
 * nombres de personas ni de organizaciones al modelo.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import {
  AiNoDisponible,
  AgenteNoConfigurado,
  cacheDeAgentes,
  obtenerAgente,
  obtenerAsistentePara,
  registrarInteraccion,
} from "../ai";
import { ES_UUID } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};
const noEncontrado = (q: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${q} no existe o no está disponible.`);
};

/** Quita posibles nombres propios gruesos y deja sólo el texto operativo. */
export const sinIdentidades = (texto: string): string =>
  texto
    .replace(/\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)+/g, "[persona]")
    .replace(/\b(UnACh|UBB|Agr[ií]cola|Universidad|Empresa)\b/gi, "[organización]")
    .trim();

/** Última descripción enviada al modelo (sólo suites: VT_ARNES_DE_PRUEBAS). */
let ultimoContextoAlModelo: string | null = null;
export const ultimoContextoAlModeloEnPrueba = (): string | null => ultimoContextoAlModelo;

export type BorradorPorSeccion = {
  code: string;
  title: string;
  draft: string;
};

/**
 * Propone borrador por sección desde checkpoints + plantilla (D23).
 * Crea o actualiza un informe en borrador con ai_assisted=true.
 */
export const proponerBorradorInforme = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
  input: { templateId?: string; periodLabel?: string } = {},
): Promise<{ report: Row; sections: BorradorPorSeccion[]; provider: string; model: string }> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(assignmentId)) validacion("El id de la asignación no es válido.");

    const asg = rows(
      await t.query(
        `SELECT asg.id, asg.status
           FROM internship_assignment asg
          WHERE asg.id = $1`,
        [assignmentId],
      ),
    )[0];
    if (!asg) return noEncontrado("Esa asignación");
    if (String(asg.status) !== "en_curso") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "El borrador con IA se pide mientras la práctica está en curso.",
      );
    }

    const templateId = input.templateId;
    if (!templateId || !ES_UUID.test(templateId)) {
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

    const secciones = Array.isArray(plantilla.sections)
      ? (plantilla.sections as { code?: string; title?: string }[])
      : [];
    if (!secciones.length) validacion("La plantilla no tiene secciones.");

    // Contexto mínimo sin identidades (D23 / VT-AI-PRIV-001).
    const resumenSeguimientos = checkpoints
      .map((c) => {
        const dia =
          c.occurred_on instanceof Date
            ? c.occurred_on.toISOString().slice(0, 10)
            : String(c.occurred_on).slice(0, 10);
        return `${dia} · ${c.kind}: ${sinIdentidades(String(c.summary ?? ""))}`;
      })
      .join("\n");

    const titulos = secciones
      .map((s) => `- ${String(s.code ?? "")}: ${String(s.title ?? "")}`)
      .join("\n");

    let agente;
    try {
      agente = await obtenerAgente(t, "AI-06", cacheDeAgentes());
    } catch (e) {
      if (e instanceof AgenteNoConfigurado) {
        throw new DomainError(
          ErrorCodes.AI_PROVIDER_UNAVAILABLE,
          "El asistente de borrador de informes no está disponible. Puedes redactar el informe a mano.",
        );
      }
      throw e;
    }
    if (!agente.enabled) {
      throw new DomainError(
        ErrorCodes.AI_PROVIDER_UNAVAILABLE,
        "El asistente de borrador de informes está deshabilitado. Puedes redactar el informe a mano.",
      );
    }

    const empezo = Date.now();
    let asistente;
    let resultado;
    try {
      asistente = obtenerAsistentePara(agente);
      const description =
        `Secciones pedidas:\n${titulos}\n\nSeguimientos (sin nombres):\n${resumenSeguimientos}`;
      if (process.env.VT_ARNES_DE_PRUEBAS === "true" || process.env.NODE_ENV === "test") {
        ultimoContextoAlModelo = description;
      }
      resultado = await asistente.estructurar({
        title: "Informe de práctica",
        description,
        territory: null,
        userId: ctx.identityId,
      });
    } catch (e) {
      if (e instanceof AiNoDisponible || (e instanceof Error && /AI_PROVIDER|mock|GEMINI/i.test(e.message))) {
        await registrarInteraccion(t, ctx, {
          purpose: "AI-06",
          agentCode: "AI-06",
          promptVersion: agente.promptVersion,
          subjectType: "internship_assignment",
          subjectId: assignmentId,
          provider: asistente?.provider ?? "desconocido",
          model: asistente?.model ?? "desconocido",
          outcome: "no_disponible",
          latencyMs: Date.now() - empezo,
        }).catch(() => undefined);
        throw new DomainError(
          ErrorCodes.AI_PROVIDER_UNAVAILABLE,
          "La asistencia de IA no está disponible ahora. Puedes redactar el informe a mano.",
        );
      }
      throw e;
    }

    // Mapear sugerencias a secciones por orden; relleno seguro si faltan.
    const drafts: BorradorPorSeccion[] = secciones.map((s, i) => {
      const code = String(s.code ?? `sec-${i + 1}`);
      const title = String(s.title ?? code);
      const sug = resultado.suggestions[i];
      const draft = sug
        ? sinIdentidades(String(sug.text ?? ""))
        : `Borrador pendiente de revisión humana para «${title}».`;
      return { code, title, draft: draft || `Borrador de «${title}».` };
    });

    const content: Record<string, string> = {};
    for (const d of drafts) content[d.code] = d.draft;

    await registrarInteraccion(t, ctx, {
      purpose: "AI-06",
      agentCode: "AI-06",
      promptVersion: agente.promptVersion,
      subjectType: "internship_assignment",
      subjectId: assignmentId,
      provider: resultado.provider,
      model: resultado.model,
      outcome: "ok",
      usage: resultado.usage,
      latencyMs: Date.now() - empezo,
    });

    const interaccion = rows(
      await t.query(
        `SELECT id FROM ai_interaction
          WHERE organization_id = $1 AND subject_id = $2 AND purpose = 'AI-06'
          ORDER BY created_at DESC LIMIT 1`,
        [ctx.organizationId, assignmentId],
      ),
    )[0];

    const periodLabel = String(input.periodLabel ?? "final").trim() || "final";
    const existente = rows(
      await t.query(
        `SELECT id FROM internship_report
          WHERE assignment_id = $1 AND template_id = $2 AND period_label = $3
            AND author_organization_id = $4 AND status = 'borrador'`,
        [assignmentId, templateId, periodLabel, ctx.organizationId],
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
          [existente.id, JSON.stringify(content), interaccion?.id ?? null],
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
            assignmentId,
            templateId,
            ctx.organizationId,
            periodLabel,
            JSON.stringify(content),
            interaccion?.id ?? null,
            ctx.identityId,
          ],
        ),
      )[0]!;
    }

    return {
      report,
      sections: drafts,
      provider: resultado.provider,
      model: resultado.model,
    };
  });
