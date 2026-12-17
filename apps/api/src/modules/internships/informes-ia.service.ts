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

const esPalabraPropia = (t: string): boolean =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{1,40}$/.test(t);

const esCaracterPalabra = (c: string | undefined): boolean =>
  c !== undefined && /[\p{L}\p{N}_]/u.test(c);

/** Reemplazo literal insensible a mayúsculas sin `new RegExp` dinámico. */
const reemplazarInsensible = (
  texto: string,
  aguja: string,
  reemplazo: string,
  soloPalabraCompleta = false,
): string => {
  if (!aguja) return texto;
  const lower = texto.toLowerCase();
  const target = aguja.toLowerCase();
  const len = target.length;
  let out = "";
  let pos = 0;
  while (pos < texto.length) {
    const idx = lower.indexOf(target, pos);
    if (idx === -1) {
      out += texto.slice(pos);
      break;
    }
    const okBorde =
      !soloPalabraCompleta ||
      (!esCaracterPalabra(texto[idx - 1]) && !esCaracterPalabra(texto[idx + len]));
    if (okBorde) {
      out += texto.slice(pos, idx) + reemplazo;
      pos = idx + len;
    } else {
      out += texto.slice(pos, idx + 1);
      pos = idx + 1;
    }
  }
  return out;
};

const esMarcadorAnon = (t: string): boolean => {
  const low = t.toLowerCase();
  return (
    low === "[organización]" ||
    low === "[organización:pedidora]" ||
    low === "[persona]" ||
    /^\[persona:\d+\]$/.test(low)
  );
};

/** Colapsa sólo marcadores idénticos adyacentes (sin backreference regex). */
const colapsarMarcadoresAdyacentes = (texto: string): string => {
  const partes = texto.split(/(\s+)/);
  const res: string[] = [];
  let prevMarcador: string | null = null;
  for (let idx = 0; idx < partes.length; idx += 1) {
    const parte = partes[idx] ?? "";
    if (/^\s+$/.test(parte)) {
      res.push(parte);
      continue;
    }
    if (esMarcadorAnon(parte)) {
      const low = parte.toLowerCase();
      if (prevMarcador === low) {
        if (res.length && /^\s+$/.test(res[res.length - 1] ?? "")) {
          res.pop();
        }
        continue;
      }
      prevMarcador = low;
      res.push(parte);
    } else {
      prevMarcador = null;
      res.push(parte);
    }
  }
  return res.join("").trim();
};

/** Identidades con rol para anonimizar el texto hacia el modelo. */
export type IdentidadesParaAnon = {
  /** Estudiante → `[persona]`. */
  persona: string;
  /** Org de acogida → `[organización]`. */
  organizacion: string;
  /** Universidad / tenant peticionario → `[organización:pedidora]`. */
  organizacionPedidora?: string;
  /**
   * Alias cortos de las orgs conocidas. Ej. `{ UnACh: "pedidora", Agrícola: "acogida" }`.
   * No es una lista abierta de instituciones.
   */
  aliasesOrg?: Record<string, "acogida" | "pedidora">;
};

/**
 * Sustituye identidades con marcadores tipados por rol.
 * El estudiante y la acogida van a `[persona]` / `[organización]`.
 * Otras personas → `[persona:N]` (N≥2); la pedidora → `[organización:pedidora]`.
 * Devuelve el texto y el mapa de terceros para rematerializar con el nombre original.
 */
export const sinIdentidades = (
  texto: string,
  identidades: Partial<IdentidadesParaAnon> | string[] = {},
  /** Contador/mapa compartido entre varios seguimientos del mismo borrador. */
  estado?: { siguientePersona: number; terceros: Record<string, string> },
): { texto: string; terceros: Record<string, string> } => {
  // Compat: suites antiguas pasaban sólo orgs conocidas como string[].
  const idents: Partial<IdentidadesParaAnon> = Array.isArray(identidades)
    ? {
        persona: "",
        organizacion: identidades[0] ?? "",
        organizacionPedidora: identidades[1] ?? "",
      }
    : identidades;

  const terceros = estado?.terceros ?? {};
  let siguientePersona = estado?.siguientePersona ?? 2;
  let base = String(texto ?? "");

  const personaEst = String(idents.persona ?? "").trim();
  const orgAcogida = String(idents.organizacion ?? "").trim();
  const orgPedidora = String(idents.organizacionPedidora ?? "").trim();

  // 1) Nombres legales enteros (más largos primero), con rol.
  const orgsRol: { nombre: string; marcador: string }[] = [];
  if (orgAcogida.length >= 3) {
    orgsRol.push({ nombre: orgAcogida, marcador: "[organización]" });
  }
  if (orgPedidora.length >= 3) {
    orgsRol.push({ nombre: orgPedidora, marcador: "[organización:pedidora]" });
  }
  orgsRol.sort((a, b) => b.nombre.length - a.nombre.length);
  for (const { nombre, marcador } of orgsRol) {
    base = reemplazarInsensible(base, nombre, marcador);
  }

  // 2) Alias cortos tipados (UnACh → pedidora, Agrícola → acogida).
  const aliases = Object.entries(idents.aliasesOrg ?? {}).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [alias, rol] of aliases) {
    if (!alias || alias.length < 3) continue;
    const marcador = rol === "pedidora" ? "[organización:pedidora]" : "[organización]";
    base = reemplazarInsensible(base, alias, marcador, true);
  }

  // 3) Nombre del estudiante → [persona] (antes del heurístico de terceros).
  if (personaEst.length >= 3) {
    base = reemplazarInsensible(base, personaEst, "[persona]");
  }

  // 4) Otras secuencias capitalizadas → [persona:N] con mapa al original.
  const tokens = base.split(/(\s+)/);
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i] ?? "";
    if (!esPalabraPropia(t)) {
      out.push(t);
      i += 1;
      continue;
    }
    let j = i + 1;
    let propias = 1;
    const partes = [t];
    while (j < tokens.length) {
      const sep = tokens[j] ?? "";
      const next = tokens[j + 1] ?? "";
      if (!/^\s+$/.test(sep) || !esPalabraPropia(next)) break;
      propias += 1;
      partes.push(next);
      j += 2;
    }
    if (propias >= 2) {
      const original = partes.join(" ");
      const marcador = `[persona:${siguientePersona}]`;
      terceros[marcador] = original;
      siguientePersona += 1;
      out.push(marcador);
      i = j;
    } else {
      out.push(t);
      i += 1;
    }
  }
  base = out.join("");

  // Colapsa sólo marcadores idénticos adyacentes (no cruza roles).
  base = colapsarMarcadoresAdyacentes(base);

  if (estado) {
    estado.siguientePersona = siguientePersona;
    estado.terceros = terceros;
  }
  return { texto: base, terceros };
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
  /**
   * Organización de acogida (quien publicó la oportunidad), no el tenant que
   * pide el borrador. Si no se puede resolver con certeza, queda vacío y el
   * marcador [organización] no se sustituye.
   */
  organizacion: string;
  /** Universidad / tenant peticionario → rematerializa `[organización:pedidora]`. */
  organizacionPedidora?: string;
  /**
   * Terceros hallados al anonimizar seguimientos: `[persona:2]` → «María González».
   * Rematerializa con el nombre original; nunca con el del estudiante.
   */
  terceros?: Record<string, string>;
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

/** NBSP antes de Ltda./SpA para que no queden solos al partir línea. */
const orgSinPartirSufijo = (nombre: string): string =>
  String(nombre ?? "").replace(
    /\s+(Ltda\.?|SpA|S\.A\.?|Ltd\.?)\s*$/i,
    "\u00A0$1",
  );

/**
 * Sustituye marcadores de anonimización por los nombres que la persona ya ve.
 * `[persona]` / `[organización]` = estudiante / acogida.
 * `[organización:pedidora]` = universidad peticionaria.
 * `[persona:N]` = tercero del seguimiento (mapa), nunca el estudiante.
 */
export const rematerializarMarcadores = (
  texto: string,
  nombres: NombresDelTenant,
): string => {
  let out = String(texto ?? "");
  const persona = String(nombres.persona ?? "").trim();
  const organizacion = orgSinPartirSufijo(String(nombres.organizacion ?? "").trim());
  const pedidora = String(nombres.organizacionPedidora ?? "").trim();
  const terceros = nombres.terceros ?? {};

  // Terceros primero (marcadores más específicos).
  for (const [marcador, original] of Object.entries(terceros)) {
    if (!marcador || !original) continue;
    out = out.split(marcador).join(original);
  }
  // Cualquier [persona:N] sin mapa → mención genérica fiel (no el estudiante).
  out = out.replace(/\[persona:\d+\]/gi, "una persona del seguimiento");

  if (persona) out = out.replace(/\[persona\]/gi, persona);
  if (pedidora) {
    out = out.replace(/\[organización:pedidora\]/gi, pedidora);
  }
  if (organizacion) {
    // «Ltda.» ya trae punto: al sustituir «[organización].» no debe quedar «Ltda..».
    out = out.replace(/\[organizaci[oó]n\](\.?)/gi, (_m, puntoTras) => {
      if (puntoTras && /\.$/.test(organizacion)) return organizacion;
      return organizacion + (puntoTras || "");
    });
  }
  out = out.replace(/\.{2,}/g, ".");
  return out;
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
  const vistos = new Set<string>();
  for (let i = 0; i < secciones.length; i += 1) {
    const s = secciones[i]!;
    const draft = rematerializarMarcadores(
      String(suggestions[i]?.text ?? "").trim(),
      nombres,
    );
    if (!esBorradorUsable(draft)) {
      throw new DomainError(ErrorCodes.AI_PROVIDER_UNAVAILABLE, MENSAJE_PROPUESTA_NO_USABLE);
    }
    const clave = draft.toLowerCase();
    if (vistos.has(clave)) {
      throw new DomainError(ErrorCodes.AI_PROVIDER_UNAVAILABLE, MENSAJE_PROPUESTA_NO_USABLE);
    }
    vistos.add(clave);
    drafts.push({ code: s.code, title: s.title, draft });
  }
  return drafts;
};

/**
 * Alias cortos tipados. Prioriza la sigla/abbreviation registrada de cada org.
 * «UnACh» sólo si la pedidora es la Adventista (o su abbreviation es UnACh);
 * nunca por el solo hecho de contener «universidad».
 */
const aliasesDeOrgs = (
  acogida: string,
  pedidora: string,
  opts: { abbreviationAcogida?: string; abbreviationPedidora?: string } = {},
): Record<string, "acogida" | "pedidora"> => {
  const out: Record<string, "acogida" | "pedidora"> = {};
  const abbrA = String(opts.abbreviationAcogida ?? "").trim();
  const abbrP = String(opts.abbreviationPedidora ?? "").trim();
  if (abbrA.length >= 2) out[abbrA] = "acogida";
  if (abbrP.length >= 2) out[abbrP] = "pedidora";
  // Alias de nombre corto de la acogida (p. ej. «Agrícola» de «Agrícola Las Vegas Ltda.»).
  if (/agr[ií]cola/i.test(acogida)) {
    out.Agrícola = "acogida";
    out.Agricola = "acogida";
  }
  // UnACh: sólo Adventista (o si la sigla registrada ya lo dijo arriba).
  if (/adventista/i.test(pedidora) && !out.UnACh) {
    out.UnACh = "pedidora";
  }
  if (/\bUBB\b|del B[ií]o/i.test(pedidora) && !out.UBB) {
    out.UBB = "pedidora";
  }
  return out;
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
                acogida.legal_name AS host_organization_name,
                acogida.abbreviation AS host_abbreviation,
                pedidora.legal_name AS requester_organization_name,
                pedidora.abbreviation AS requester_abbreviation
           FROM internship_assignment asg
           JOIN internship_application a ON a.id = asg.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
           JOIN person p ON p.id = a.applicant_person_id
           JOIN organization acogida ON acogida.id = o.organization_id
           JOIN organization pedidora ON pedidora.id = $2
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
    const persona = String(asg.applicant_name ?? "").trim();
    const organizacion = String(asg.host_organization_name ?? "").trim();
    const organizacionPedidora = String(asg.requester_organization_name ?? "").trim();
    const identidades: IdentidadesParaAnon = {
      persona,
      organizacion,
      organizacionPedidora,
      aliasesOrg: aliasesDeOrgs(organizacion, organizacionPedidora, {
        abbreviationAcogida: String(asg.host_abbreviation ?? ""),
        abbreviationPedidora: String(asg.requester_abbreviation ?? ""),
      }),
    };
    const estadoAnon = { siguientePersona: 2, terceros: {} as Record<string, string> };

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
        const { texto } = sinIdentidades(
          String(c.summary ?? ""),
          identidades,
          estadoAnon,
        );
        return `${dia} · ${c.kind}: ${texto}`;
      })
      .join("\n");

    const nombres: NombresDelTenant = {
      persona,
      organizacion,
      organizacionPedidora,
      terceros: { ...estadoAnon.terceros },
    };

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
