"""Regenera STACK_TECNOLOGICO_SAAS.docx (A4, estilos, figuras, MER/MR)."""

from __future__ import annotations

import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

ROOT = Path(r"F:\Code\VT")
HERE = Path(__file__).resolve().parent
FIG = HERE / "figures"
OUT_DOCX = ROOT / "STACK_TECNOLOGICO_SAAS.docx"
OUT_MD = ROOT / "STACK_TECNOLOGICO_SAAS.md"

BRAND = RGBColor(0x19, 0x2D, 0x65)
BRAND2 = RGBColor(0x25, 0x3E, 0x86)
ACCENT = RGBColor(0xAC, 0x55, 0x00)
INK = RGBColor(0x2F, 0x32, 0x38)
MUTED = RGBColor(0x54, 0x59, 0x62)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
HEAD_BG = "253E86"
ALT_BG = "F2F9FF"
LINE = "C9CDD6"


def shade(cell, hex_color: str) -> None:
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_color)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)


def borders(cell, color=LINE) -> None:
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcBorders = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:color"), color)
        tcBorders.append(el)
    tcPr.append(tcBorders)


def set_cell_text(cell, text, *, bold=False, color=INK, size=9, fill=None, align="left"):
    if fill:
        shade(cell, fill)
    borders(cell)
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.08
    if align == "center":
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    run.font.name = "Calibri"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = color


def prevent_row_split(row) -> None:
    tr = row._tr
    trPr = tr.get_or_add_trPr()
    cant = OxmlElement("w:cantSplit")
    trPr.append(cant)


def add_table(doc, headers, rows, col_widths_cm):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    for i, h in enumerate(headers):
        set_cell_text(table.rows[0].cells[i], h, bold=True, color=WHITE, size=9, fill=HEAD_BG)
    prevent_row_split(table.rows[0])
    for r_i, row in enumerate(rows):
        fill = ALT_BG if r_i % 2 == 0 else "FFFFFF"
        for c_i, val in enumerate(row):
            set_cell_text(table.rows[r_i + 1].cells[c_i], val, size=9, fill=fill)
        prevent_row_split(table.rows[r_i + 1])
    tbl = table._tbl
    tblPr = tbl.tblPr if tbl.tblPr is not None else OxmlElement("w:tblPr")
    tblW = OxmlElement("w:tblW")
    total = int(sum(col_widths_cm) * 567)  # twips approx cm*567
    tblW.set(qn("w:w"), str(total))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)
    grid = tbl.find(qn("w:tblGrid"))
    if grid is not None:
        for i, w in enumerate(col_widths_cm):
            grid[i].set(qn("w:w"), str(int(w * 567)))
    for row in table.rows:
        for i, w in enumerate(col_widths_cm):
            row.cells[i].width = Cm(w)
    doc.add_paragraph()
    return table


def style_doc(doc: Document) -> None:
    styles = doc.styles
    styles["Normal"].font.name = "Calibri"
    styles["Normal"].font.size = Pt(11)
    styles["Normal"].font.color.rgb = INK
    styles["Normal"].paragraph_format.space_after = Pt(8)
    styles["Normal"].paragraph_format.line_spacing = 1.15
    for name, size, space_before, color in (
        ("Heading 1", 16, 16, BRAND),
        ("Heading 2", 13, 12, BRAND2),
        ("Heading 3", 12, 10, ACCENT),
    ):
        st = styles[name]
        st.font.name = "Calibri"
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = color
        st.paragraph_format.space_before = Pt(space_before)
        st.paragraph_format.space_after = Pt(6)
        st.paragraph_format.keep_with_next = True


def set_margins(section, *, landscape=False):
    if landscape:
        section.page_width = Cm(29.7)
        section.page_height = Cm(21.0)
    else:
        section.page_width = Cm(21.0)
        section.page_height = Cm(29.7)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(2.2)
    section.header_distance = Cm(0.8)
    section.footer_distance = Cm(0.8)


def add_header_footer(section, *, first_empty=False):
    section.different_first_page_header_footer = first_empty
    header = section.header
    header.is_linked_to_previous = False
    hp = header.paragraphs[0]
    hp.clear()
    hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
    r = hp.add_run("VinculaTerritorio  ·  Stack tecnológico SaaS")
    r.font.size = Pt(9)
    r.font.color.rgb = BRAND2
    r.bold = True
    r2 = hp.add_run("    VS-01  ·  documento rector  ·  v1.3")
    r2.font.size = Pt(9)
    r2.font.color.rgb = MUTED

    footer = section.footer
    footer.is_linked_to_previous = False
    fp = footer.paragraphs[0]
    fp.clear()
    fp.alignment = WD_ALIGN_PARAGRAPH.LEFT
    a = fp.add_run("Uso interno  ·  Anexo §12: cambio de stack = ADR / CR-VT  ·  ")
    a.font.size = Pt(8)
    a.font.color.rgb = MUTED
    # PAGE field
    run = fp.add_run()
    fld1 = OxmlElement("w:fldChar")
    fld1.set(qn("w:fldCharType"), "begin")
    run._r.append(fld1)
    run2 = fp.add_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    run2._r.append(instr)
    run3 = fp.add_run()
    fld2 = OxmlElement("w:fldChar")
    fld2.set(qn("w:fldCharType"), "end")
    run3._r.append(fld2)
    b = fp.add_run("  ·  31 agosto 2026")
    b.font.size = Pt(8)
    b.font.color.rgb = MUTED


def p(doc, text, *, size=11, bold=False, color=INK, space=8, italic=False, align="left"):
    para = doc.add_paragraph()
    para.paragraph_format.space_after = Pt(space)
    para.paragraph_format.space_before = Pt(0)
    if align == "center":
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif align == "justify":
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    run = para.add_run(text)
    run.font.name = "Calibri"
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    run.font.color.rgb = color
    return para


def bullet(doc, text):
    para = doc.add_paragraph(style="List Bullet")
    para.clear()
    run = para.add_run(text)
    run.font.name = "Calibri"
    run.font.size = Pt(11)
    run.font.color.rgb = INK
    para.paragraph_format.space_after = Pt(3)
    return para


def caption(doc, text):
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_before = Pt(4)
    para.paragraph_format.space_after = Pt(12)
    run = para.add_run(text)
    run.italic = True
    run.font.size = Pt(9)
    run.font.color.rgb = MUTED
    run.font.name = "Calibri"


def add_fig(doc, name, cap, width_cm=16.8):
    path = FIG / name
    if not path.exists():
        p(doc, f"[Figura ausente: {name}]", italic=True, color=ACCENT)
        return
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_before = Pt(6)
    para.paragraph_format.space_after = Pt(2)
    run = para.add_run()
    run.add_picture(str(path), width=Cm(width_cm))
    caption(doc, cap)


def hrule_cover(doc):
    para = doc.add_paragraph()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "18")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "253E86")
    pBdr.append(bottom)
    para._p.get_or_add_pPr().append(pBdr)


def build() -> None:
    sys.path.insert(0, str(HERE))
    import figures as figmod

    figmod.render_all()

    doc = Document()
    style_doc(doc)
    sec0 = doc.sections[0]
    set_margins(sec0)
    add_header_footer(sec0, first_empty=True)

    # —— Portada ——
    for _ in range(3):
        doc.add_paragraph()
    p(doc, "VINCULATERRITORIO", size=12, bold=True, color=ACCENT, space=0, align="left")
    p(doc, "Stack tecnológico SaaS — línea base de VinculaTerritorio", size=28, bold=True, color=BRAND, space=4)
    p(
        doc,
        "Línea base de arquitectura, modelo de datos y seguridad",
        size=14,
        color=MUTED,
        space=12,
    )
    hrule_cover(doc)
    p(
        doc,
        "Plataforma B2B multi-tenant de vinculación universidad–territorio (Ñuble / Biobío).",
        size=12,
        space=6,
    )
    p(doc, "Slice vigente: VS-01  ·  identidad → contexto → Need → IA HITL → Challenge → auditoría", size=12, space=16)

    add_table(
        doc,
        ["Campo", "Valor"],
        [
            ["Versión del documento", "1.3  (deploy inmediato: Vercel, no GCP)"],
            ["Fecha", "31 de agosto de 2026"],
            ["Clasificación", "Uso interno — no es especificación de producto (manda specs/)"],
            ["Alcance del MER", "VS-01: 8 tablas del DDL 0001–0003. No es el modelo V1.0 completo."],
            ["Hogar de código", r"vinculaterritorio-repo/"],
            ["Hogar de ADR", r"vinculaterritorio-repo/docs/adr/"],
            ["Candado", "Anexo §12 — cambiar el stack exige ADR y CR-VT"],
            ["Estado NestJS", "Adoptado (ADR-068). Fastify cerrado. Ratificación humana pendiente."],
        ],
        [5.0, 11.8],
    )

    p(
        doc,
        "Elaborado por inspección del repositorio (DDL, ADR, OpenAPI, CODE-03, F1). "
        "Ninguna tecnología se afirma sin evidencia. Lo ausente se marca como brecha, no como hecho.",
        size=10,
        italic=True,
        color=MUTED,
    )

    doc.add_page_break()

    # —— Control de cambios ——
    doc.add_heading("Control del documento", level=1)
    add_table(
        doc,
        ["Ver.", "Fecha", "Qué cambió"],
        [
            ["1.0", "27-08-2026", "Alta L-025. NestJS/Fastify abiertos. Sin diagramas. Texto ASCII de capas."],
            [
                "1.1",
                "31-08-2026",
                "Formato y figuras. Aún mezclaba actas (17/17, Drizzle cableable, worker) con el árbol real.",
            ],
            [
                "1.2",
                "31-08-2026",
                "Inspección archivo:línea. Tests tautológicos no cuentan. Roles mock ≠ DDL.",
            ],
            [
                "1.3",
                "31-08-2026",
                "Dueño: deploy solo Vercel por el momento. GCP IaC no se aplica. "
                "NestJS Map incompatible con serverless. Host de Postgres = P-25 residual.",
            ],
        ],
        [2.0, 3.2, 11.6],
    )

    doc.add_heading("Cómo leer este documento", level=2)
    p(
        doc,
        "Este archivo es el estándar tecnológico. No sustituye el DDL ni la spec. "
        "Ante conflicto: specs/ manda (con conciliación); el modelo relacional vivo es "
        "vinculaterritorio-repo/db/migrations/; las decisiones humanas siguen en gobernanza/PREGUNTAS_ABIERTAS.md.",
        align="justify",
    )
    bullet(doc, "Tres estados, nunca mezclarlos: (1) código en el árbol, (2) DDL/SQL, (3) baseline/ADR sin archivo de código.")
    bullet(doc, "Figuras 1–2: actores y runtime de VS-01 (need/challenge), no un SaaS genérico.")
    bullet(doc, "Figura 3 + tablas §8: MER y modelo relacional copiados del DDL 0001–0003.")
    bullet(doc, "Figuras 4–5: lo que el código hace hoy (Map + PolicyGuard de 4 acciones) frente al objetivo CODE-05.")

    doc.add_heading("Contenido", level=2)
    for line in (
        "1. El producto (VS-01), no un stack genérico",
        "2. Inventario de evidencia (archivo:línea)",
        "3. Principios no negociables",
        "4. Vista de contexto",
        "5. Contenedores de runtime",
        "6. Estándar por capa",
        "7. Tecnologías rechazadas",
        "8. Modelo de datos — MER, relacional, RLS, brechas",
        "9. Almacenes (Postgres, GCS, sesión)",
        "10. Identidad, sesión y autorización",
        "11. Seguridad de base",
        "12. Ambientes y despliegue",
        "13. Módulos transversales",
        "14. Estado de construcción",
        "15. Brechas priorizadas",
        "16. Hoja de ruta",
        "17. Anexo §12 — candado",
        "18. Fuentes",
    ):
        bullet(doc, line)

    # —— 1 producto ——
    doc.add_heading("1. El producto (VS-01), no un stack genérico", level=1)
    p(
        doc,
        "VinculaTerritorio es un SaaS B2B multi-tenant de vinculación universidad–territorio "
        "(Ñuble / Biobío). El slice que este documento cubre es VS-01: una persona autentica, "
        "elige un contexto (membresía vigente), registra una necesidad territorial en borrador, "
        "puede pedir a la IA que la estructure (humano en el circuito), la convierte en un desafío "
        "en draft y deja traza en auditoría. No hay matching, no hay indicadores M10, no hay "
        "admisibilidad ni publicación. Eso está en spec.md y en las historias VT-US-0001..0010.",
        align="justify",
    )
    add_table(
        doc,
        ["En el producto se llama", "En el DDL / API", "Quién lo usa en VS-01"],
        [
            ["Necesidad (borrador)", "tabla need · /needs", "Gestor institucional o de empresa"],
            ["Desafío (tras convertir)", "tabla challenge · /challenges", "Mismo gestor; admisibilidad = VS-02"],
            ["Contexto activo", "membership + cookie vt_sid", "Quien tiene membresía active y vigente"],
            ["Organización (tenant)", "organization.kind univ|empresa|estado|operador", "Una org a la vez; no se envía desde el cliente"],
            ["Historial", "audit_event append-only", "Lectura en /audit/{tipo}/{id}"],
        ],
        [4.4, 6.2, 6.2],
    )
    p(
        doc,
        "Los HTML de producto (no el prototipo C1 congelado) son specs/001-vs01-ui/design/30-shell.html "
        "hasta 34-conversion-historial.html. vt-web debe recrearlos, no copiar el markup.",
        align="justify",
    )

    # —— 2 evidencia ——
    doc.add_heading("2. Inventario de evidencia (inspección 31-08-2026)", level=1)
    p(
        doc,
        "Tres columnas de verdad. «Declarado en un acta» no cuenta si el archivo contradice el acta. "
        "L-038 (17/17) y L-044 (cookie Secure, 20+ tests web) quedan objetadas aquí: el código manda.",
        align="justify",
    )
    add_table(
        doc,
        ["Qué", "Ruta real", "Qué hace de verdad"],
        [
            ["Demo arnés (Ñuble)", "apps/api/src/demo/mem-db.ts", "Personas María/Rodrigo; necesidad de frambuesa (San Carlos) y miel (Quillón). Territorio real del slice. El mock Nest usa «Organización Ejemplo»: no mezclarlos."],
            ["DDL identidad", "db/migrations/0001_identity_core.sql", "person, vt_identity, authentication_identity, organization, membership, vista active_membership. Roles: gestor_institucional | gestor_regional."],
            ["DDL dominio", "db/migrations/0002_need_challenge_audit.sql", "need, challenge, audit_event. original_text; need_id nullable."],
            ["DDL RLS", "db/migrations/0003_roles_rls.sql", "vt_app_runtime NOBYPASSRLS; FORCE RLS en need/challenge/audit_event."],
            ["Suite tenant", "db/tests/cross-tenant.sql", "8 controles SQL. Requiere Postgres; no está en CI (P-12)."],
            ["Dominio need", "apps/api/src/modules/needs/need.service.ts", "7 tests con Tx falso (T1–T5). No abren Cloud SQL."],
            ["HTTP NestJS", "apps/api/src/main.ts  prefix api/v1", "Controladores session, context, needs, challenges, audit."],
            ["Sesión mock", "context.controller.ts:88", "Set-Cookie: vt_sid=…; Path=/; HttpOnly; SameSite=Lax  — sin Secure. identityId=user-1, role=member (no es el CHECK del DDL)."],
            ["GET /contexts", "context.controller.ts:52", "return []  siempre."],
            ["PolicyGuard", "guards/policy.guard.ts:57-58", "Si hay ctx, permite need.create|view y challenge.create|view. No lee el rol."],
            ["vt-web", "apps/web/src/app/{page,needs,needs/[id],challenges}", "Next.js ^15, React ^19. Falta /needs/new (el CTA de home apunta ahí)."],
            ["Tests HTTP API", "apps/api/src/app.test.ts", "10 it() con expect(true).toBe(true) y FIXME. No son evidencia."],
            ["Tests web", "apps/web/src/__tests__/smoke.test.ts", "Igual: tautologías. No montan React ni pegan a la API."],
            ["UI átomos", "packages/ui  Button + Input", "Exportados en packages/ui/src/index.ts. Textarea no está."],
            ["Tokens", "packages/ui/src/styles/tokens.css", "Fuente visual. check:contrast 39/39 (script en el repo)."],
            ["OpenAPI", "specs/001-vs01/contracts/openapi.yaml", "12 grupos de ruta; cookie BFF, no bearer."],
            ["IaC staging GCP", "infra/envs/staging/main.tf", "POSTGRES_18 declarado. Dueño 31-08: NO apply. Deploy vigente = Vercel. No hay vercel.json."],
            ["Vercel", "—", "Decisión humana: único deploy por ahora. Encaje nativo: vt-web Next.js. NestJS + Map de sesión no son nativos."],
            ["Drizzle", "—", "Cero package.json con drizzle. No existe ADR-013 en docs/adr/."],
            ["vt-worker", "—", "ADR-001 lo nombra. No hay apps/worker."],
            ["Auth0", "middleware comentario L.15", "CODE-05 / bloqueo A6. Cero SDK Auth0 en package.json."],
        ],
        [3.2, 5.8, 7.8],
    )

    doc.add_heading("2.1 Qué NO es este stack todavía", level=2)
    p(
        doc,
        "No hay segundo runtime. No hay Redis. No hay GCS en código. No hay pgvector en migraciones. "
        "PolicyGuard no es el motor RBAC+ABAC de ADR-027: es una lista de cuatro strings. "
        "withTenantContext sí existe en packages/auth y los tests T1/T2 lo cubren con un Tx de mentira; "
        "los controladores Nest aún no demuestran HTTP+RLS juntos (app.test.ts vacío de verdad).",
        align="justify",
    )

    # —— 3 principios (was 3) ——
    doc.add_heading("2.2 Decisiones de stack (objetivo vs código)", level=2)
    add_table(
        doc,
        ["Decisión", "Estado real"],
        [
            ["TypeScript end-to-end; no Python/FastAPI", "Cerrada en L-025. No hay código Python de producto."],
            ["NestJS 10+ como HTTP de vt-api", "Código: @nestjs/* ^10.3. ADR-068 en docs/adr/. Firma humana pendiente."],
            ["Fastify", "No está en package.json. Cerrado frente a NestJS."],
            ["PostgreSQL 18 + RLS FORCE", "DDL 0001–0003 + IaC POSTGRES_18. Suite SQL no corre en CI."],
            ["Drizzle ORM", "Ausente: ni npm ni ADR en docs/adr/. No afirmarlo como cableado."],
            ["pgvector", "ADR-063 en docs/adr/; CREATE EXTENSION no está en 0001–0003."],
            ["GCS", "Baseline/ADR de archivos; cero cliente GCS en apps/."],
            ["Auth0 OIDC+PKCE vía BFF", "Objetivo S-001/CODE-05. Hoy Map + cookie. Cero SDK Auth0."],
            ["JWT en el cliente", "Cero localStorage de tokens (búsqueda en apps/web)."],
            ["Redis / DuckDB / Tailwind", "Cero dependencias. No usarlos para TTL."],
            ["Una BD; organization_id", "ADR-001 y ADR-003 sí están en docs/adr/."],
            ["Vercel (deploy ahora)", "Dueño 31-08. Solo Vercel, no GCP. No hay vercel.json. Next.js encaja; NestJS+Map no."],
        ],
        [8.0, 8.8],
    )

    # —— 3 ——
    doc.add_heading("3. Principios no negociables", level=1)
    for t in (
        "API-first: la capacidad nace en OpenAPI; las acciones de negocio son POST …/actions/x, no un PATCH de status.",
        "Contratos tipados: packages/contracts es el espejo TypeScript del OpenAPI. DTO ≠ entidad.",
        "Multi-tenancy por identidad: el tenant jamás proviene de header, path o payload del cliente.",
        "Doble barrera: Policy Engine en proceso + RLS FORCE. Un WHERE olvidado no basta para una fuga.",
        "Mínimo privilegio: vt_app_runtime NOLOGIN NOBYPASSRLS. Auditoría sin UPDATE/DELETE.",
        "Trazabilidad: VT-* → S-### → código → prueba → commit. audit_event.detail solo IDs.",
        "IA con humano en el circuito: propone; la persona decide. «Aplicar» toma el texto editado.",
        "Guardar ≠ publicar. Cambiar de contexto recalcula permisos; no otorga nuevos.",
        "Pruebas como evidencia: nada se declara terminado sin ejecutarse.",
        "Despliegue reproducible: IaC + contenedores. Prohibido el cambio manual en producción.",
    ):
        bullet(doc, t)

    # —— 4-5 figuras ——
    doc.add_heading("4. Vista de contexto", level=1)
    add_fig(doc, "fig-01-contexto.png", "Figura 1. Actores VS-01 (gestor institucional / regional) y el slice necesidad → desafío. Matching fuera de alcance.")

    doc.add_heading("5. Contenedores de runtime", level=1)
    p(
        doc,
        "Monolito modular (ADR-001, archivo real): un despliegue de API y uno de web. "
        "ADR-001 también nombra vt-worker; ese directorio no existe. Los 13 módulos del DMR "
        "no están en código: VS-01 son need + challenge + identidad. Microservicios y BD por módulo siguen fuera.",
        align="justify",
    )
    add_fig(doc, "fig-02-contenedores.png", "Figura 2. Contenedores: navegador, vt-web, vt-api NestJS, worker y almacenes.")

    # —— 6 ——
    doc.add_heading("6. Estándar por capa", level=1)
    add_table(
        doc,
        ["Capa", "Tecnología", "En el repo", "Decisión"],
        [
            ["Frontend", "Next.js ^15 + React ^19", "apps/web: 4 rutas. Falta /needs/new. Tests tautológicos.", "Confirmado como objetivo"],
            ["UI", "tokens.css; Button + Input", "packages/ui/src/index.ts exporta esos dos. P-20 Lucide.", "Ajustado: sin Tailwind"],
            ["API", "NestJS ^10.3", "Controladores reales; app.test.ts no pega HTTP", "Ajustado: no FastAPI; no Fastify"],
            ["Contrato", "OpenAPI 3 + @vt/contracts", "openapi.yaml; tipos a mano", "Confirmado; codegen pendiente"],
            ["Datos", "PG 18 + SQL versionado", "0001–0003. Drizzle no está en el monorepo", "Ajustado: no SQLAlchemy"],
            ["Analítica", "Mismo PG; data/dimensiones.md", "P-03 PROPUESTA. Cero tablero", "Ajustado: no DuckDB"],
            ["AuthN", "Cookie vt_sid mock", "context.controller.ts:88 sin Secure. Auth0=CODE-05", "Objetivo: no JWT-en-cliente"],
            ["AuthZ", "PolicyGuard 4 acciones + RLS DDL", "Guard no lee membership.role. RLS sí en SQL", "ADR-027 es el objetivo, no el código"],
            ["Async", "Cloud Tasks + outbox (baseline)", "No hay apps/worker ni outbox table", "Ajustado: no Redis"],
            ["Archivos", "GCS (baseline)", "Sin código VS-01", "Ajustado: no S3"],
            ["Obs.", "correlationId en middleware", "UUID por request. Sin OTel SDK", "Parcial"],
            ["IaC", "OpenTofu staging (archivo)", "No apply. Deploy ahora = Vercel (sin vercel.json)", "Aplazado"],
            ["CI/CD", "GitHub Actions + WIF (tf)", "No hay .github/workflows (P-12)", "No materializado"],
            ["Repo", "pnpm-workspace apps/* packages/*", "apps/api + apps/web; packages/ui, contracts, auth", "L-004 anidado"],
        ],
        [2.8, 4.6, 5.6, 3.8],
    )

    # —— 7 ——
    doc.add_heading("7. Tecnologías rechazadas", level=1)
    p(
        doc,
        "El encargo original mencionaba FastAPI, SQLAlchemy, DuckDB, Redis, S3, Tailwind y JWT en el navegador. "
        "Se contrastaron contra el baseline y el código. Incorporarlas exige ADR + CR-VT y reescribir lo ya probado.",
        align="justify",
    )
    add_table(
        doc,
        ["Rechazada", "Por qué", "No sustituir con"],
        [
            ["FastAPI / Python", "Cero evidencia; ADR-011 TS", "Un segundo runtime «por el equipo»"],
            ["Fastify", "Cerrado 31-08 a favor de NestJS", "Reabrir sin ADR-068 revertido"],
            ["SQLAlchemy / Alembic", "Migraciones SQL ya existen", "ORM Python paralelo"],
            ["Redis", "Baseline §69; no hay sesión-store", "TTL de cookie ni caché de membresía de larga vida"],
            ["DuckDB", "EX-11; analítica V1.0 en PG", "Warehouse embebido en el API"],
            ["S3 / Azure Blob", "Estándar GCS en GCP", "«Blob storage» genérico sin ADR"],
            ["Tailwind", "Duplicaría tokens.css", "Utilidades que reescriban color"],
            ["JWT en el cliente", "B4 §36–38; revocación lenta si el tenant va en el token", "SPA con access token en JS"],
            ["BD por tenant o módulo", "ADR-001 / ADR-003", "Schema-per-tenant"],
            ["OPA / service mesh / K8s", "V1.0 no los justifica", "Motor de políticas externo ahora"],
        ],
        [4.0, 6.4, 6.4],
    )

    # —— 8 modelo de datos ——
    doc.add_heading("8. Modelo de datos", level=1)
    p(
        doc,
        "Fuentes, en este orden: migraciones 0001_identity_core.sql, 0002_need_challenge_audit.sql, "
        "0003_roles_rls.sql → ADR-003, 026, 027, 042, 043, 045 → data/modelo-logico.md. "
        "El diagrama draw.io vivo está en data/DIAGRAMA_MER_VS01.drawio.",
        align="justify",
    )

    doc.add_heading("8.1 MER (entidad–relación)", level=2)
    p(
        doc,
        "El MER muestra solo lo que Postgres crea hoy. Las cajas de cobre son el tenant. "
        "Need, challenge y audit_event llevan RLS FORCE. La vista active_membership no es tabla: filtra vigencia.",
        align="justify",
    )
    add_fig(doc, "fig-03-mer.png", "Figura 3. MER VS-01. Regenerable desde docs/stack-tecnologico/figures.py.", width_cm=16.9)

    doc.add_heading("8.2 Modelo relacional — catálogo de tablas", level=2)
    p(doc, "Identidad (0001)", bold=True, space=4)
    add_table(
        doc,
        ["Tabla", "PK", "FK / unique", "Notas"],
        [
            ["person", "id uuid", "—", "Persona real. full_name PII. deactivated_at conserva atribución."],
            ["vt_identity", "id uuid", "person_id UNIQUE → person", "1:1. Identidad canónica (ADR-045, VT-IAM-RF-001)."],
            [
                "authentication_identity",
                "id uuid",
                "vt_identity_id; UNIQUE(provider, subject)",
                "Auth0 / Google / SAML. email PII. El email solo no vincula (B4 §43).",
            ],
            [
                "organization",
                "id uuid",
                "ecosystem_id sin FK",
                "Tenant. kind: universidad | empresa | estado | operador. B-01.",
            ],
            [
                "membership",
                "id uuid",
                "identity + org; UNIQUE(identity, org, role)",
                "status active|suspended|revoked. valid_from / valid_until.",
            ],
            ["active_membership", "(vista)", "—", "status=active y vigencia. Solo éstas habilitan contexto."],
        ],
        [4.2, 2.6, 4.8, 5.2],
    )
    p(doc, "Dominio y auditoría (0002)", bold=True, space=4)
    add_table(
        doc,
        ["Tabla", "PK", "Tenant / FK", "CHECK / índices"],
        [
            [
                "need",
                "id uuid",
                "organization_id T; created_by → vt_identity",
                "status draft|structured|converted|archived; visibility private|ecosystem|public. INDEX(org, status). original_text no lo pisa la IA.",
            ],
            [
                "challenge",
                "id uuid",
                "organization_id T; need_id 0..1; created_by",
                "status draft|submitted|admissible|published|closed. INDEX(org, status), INDEX(need_id).",
            ],
            [
                "audit_event",
                "id bigserial",
                "organization_id T; actor_identity?",
                "performed_by_ai. detail jsonb solo IDs. INDEX(org, occurred_at DESC). Append-only.",
            ],
        ],
        [3.2, 2.4, 4.8, 6.4],
    )

    doc.add_heading("8.3 Cardinalidades", level=2)
    add_table(
        doc,
        ["Relación", "Card.", "Regla de negocio"],
        [
            ["person ↔ vt_identity", "1:1", "Una identidad canónica por persona (UNIQUE person_id)."],
            ["vt_identity → authentication_identity", "1:N", "Varios mecanismos de acceso; UNIQUE(provider, subject)."],
            ["vt_identity ↔ organization vía membership", "N:N", "Varias membresías; una activa a la vez en la sesión."],
            ["organization → need | challenge | audit_event", "1:N", "Discriminador de tenant. RLS en las tres."],
            ["need → challenge", "0..1 en el desafío", "need_id nullable: el desafío puede nacer directo (VT-M03-RF-003)."],
            ["vt_identity → need/challenge", "1:N created_by", "Autoría. No es el tenant."],
        ],
        [5.6, 3.4, 7.8],
    )

    doc.add_heading("8.4 Roles de base de datos y privilegios (0003)", level=2)
    add_table(
        doc,
        ["Rol", "Atributos", "Privilegios"],
        [
            ["vt_migrator", "Dueño de objetos (sesión de migración)", "DDL. No es el rol de la aplicación."],
            [
                "vt_app_runtime",
                "NOLOGIN NOBYPASSRLS",
                "need/challenge: SELECT INSERT UPDATE DELETE. Identidad/org: SELECT. audit_event: SELECT INSERT. Sin UPD/DEL en auditoría.",
            ],
        ],
        [3.6, 5.4, 7.8],
    )
    p(
        doc,
        "Función vt_current_org() lee current_setting('vt.organization_id', true). NULL ⇒ ninguna fila pasa (fallo seguro). "
        "El contexto se fija con set_config(..., true) local a la transacción (ADR-042), para no filtrar entre conexiones del pool.",
        align="justify",
    )

    doc.add_heading("8.5 Defensa en profundidad (RLS)", level=2)
    add_fig(doc, "fig-04-rls.png", "Figura 4. Cadena cookie → RequestContext → PolicyGuard → withTenantContext → RLS FORCE.")

    doc.add_heading("8.6 Lo que el MER no es: analítica dimensional", level=2)
    p(
        doc,
        "Las dimensiones canónicas (tiempo, territorio, organización, módulo, rol, estado) viven en data/dimensiones.md "
        "y ADR-061. Territorio hoy es texto libre (B-02): declarar «dimensión territorio» sin lista controlada sería "
        "prometer lo que el modelo no soporta. Comparaciones interinstitucionales están bloqueadas hasta umbrales small-N (P-16). "
        "No hay tablas IndicatorDefinition / Measurement en VS-01.",
        align="justify",
    )

    doc.add_heading("8.7 Brechas de modelo (B-01 … B-09)", level=2)
    add_table(
        doc,
        ["ID", "Falta", "Por qué importa", "Fase"],
        [
            ["B-01", "Tabla ecosystem", "organization.ecosystem_id sin FK; WF-02 muestra ecosistema", "VS-01"],
            ["B-02", "Territorio controlado", "need.territory es texto; el prototipo es lista del ecosistema", "VS-01"],
            ["B-03", "Tabla unit (P0)", "VT-M01-RF-002; jerarquía organizacional", "Refinamiento / P-07"],
            ["B-04", "Último contexto", "WF-02 lo muestra; ninguna tabla lo guarda", "VS-01"],
            ["B-05", "challenge_assessment", "Admisibilidad VS-02", "VS-02"],
            ["B-06", "Trigger updated_at / versión", "Columna existe. 409 documentado para need ya convertida. Precondición HTTP no está en tests reales.", "Parcial"],
            ["B-07", "Transactional outbox", "Eventos async; VS-01 audita en síncrono", "WP16"],
            ["B-08", "M02, M04–M13", "Capability, Match, Project, indicadores…", "Post VS-01"],
            ["B-09", "Tabla session", "Hoy Map en proceso; métricas de login vía audit_event", "CODE-05"],
        ],
        [2.0, 4.2, 7.4, 3.2],
    )

    # —— 9 ——
    doc.add_heading("9. Almacenes", level=1)
    add_fig(doc, "fig-06-almacenes.png", "Figura 6. Tres clases de dato: OLTP, objetos, sesión (la sesión no es una BD de producto).")
    p(
        doc,
        "No hay «blob storage» abstracto: el estándar es GCS. VS-01 casi no persiste archivos; eso no reabre S3. "
        "pgcrypto sí está en 0001 (gen_random_uuid). pgvector no. La sugerencia de usar Redis para TTL de la cookie mock "
        "contradice este documento y no se adopta.",
        align="justify",
    )

    # —— 10 ——
    doc.add_heading("10. Identidad, sesión y autorización", level=1)
    p(
        doc,
        "Objetivo (S-001, ADR-026/027, no el código de hoy): BFF + cookie HttpOnly+Secure + PKCE + "
        "membresía revalidada contra active_membership + policy por rol y atributos + RLS. "
        "Hoy el middleware solo lee un Map; el Guard acepta cuatro acciones si hay sesión; el rol mock es «member», "
        "que ni siquiera existe en el CHECK del DDL. No es un SPA con JWT. organizationId no se toma del body "
        "en need.service (T2); sí se ignora el del cliente en el servicio de dominio, no en un test HTTP.",
        align="justify",
    )
    add_fig(doc, "fig-05-sesion.png", "Figura 5. Izquierda: lo que opera hoy. Derecha: S-001 / CODE-05.")
    add_table(
        doc,
        ["Aspecto", "Hoy (CODE-03)", "Objetivo (CODE-05)"],
        [
            ["Login", "Mock user-1 / org-1", "Auth0 Authorization Code + PKCE"],
            ["Cookie", "vt_sid HttpOnly SameSite=Lax", "+ Secure en HTTPS"],
            ["Tokens en JS", "Cero", "Cero (viven en el BFF)"],
            ["Refresh / TTL", "No hay", "Refresh en el BFF; max-age de cookie"],
            ["Store", "Map en proceso", "Sesión de servidor (no Redis)"],
            ["Autorización", "PolicyGuard + RLS", "Igual; catálogo de acciones más amplio"],
            ["Membresía revocada", "Parcial (FIXME en activate)", "Rechazo 403 en API + RLS"],
        ],
        [3.6, 6.6, 6.6],
    )

    # —— 11 ——
    doc.add_heading("11. Seguridad de base", level=1)
    add_table(
        doc,
        ["Dominio", "Estándar"],
        [
            ["Autenticación", "Auth0 OIDC+PKCE; cookie Secure/HttpOnly/SameSite; MFA en roles privilegiados (VT-SEC-IAM-003)."],
            ["Autorización", "Objetivo ADR-027: policy.assert. Hoy: PolicyGuard con 4 strings si hay ctx. RLS sí en DDL."],
            ["Tenant", "T2: organizationId del body ignorado. Suite db/tests/cross-tenant.sql 8/8. VT-TST-VS01-011..015."],
            ["Secretos", "Secret Manager; CI por WIF; .gitignore bloquea .env y tfstate."],
            ["Auditoría", "Append-only; detail sin PII ni texto de Need; performed_by_ai para HITL."],
            ["Archivos", "Cuarentena → magic bytes → escaneo → signed URL temporal. Nunca públicos permanentes."],
            ["Logs", "correlationId; sin nombres, correos ni contenido de usuario (data/privacidad.md)."],
            ["Ley 21.719", "Vigencia 01-12-2026. Mapeo preliminar; validación legal P-04. Retention Matrix vacía."],
        ],
        [3.6, 13.2],
    )

    # —— 12 ——
    doc.add_heading("12. Ambientes y despliegue", level=1)
    p(
        doc,
        "Decisión del dueño (31-08-2026): el deploy vigente es solo Vercel; GCP no se usa por el momento. "
        "Eso no borra el Anexo §12 ni el IaC en infra/envs/staging: se aplazan. No hay vercel.json en el árbol.",
        align="justify",
    )
    add_fig(
        doc,
        "fig-07-despliegue.png",
        "Figura 7. Ahora Vercel (vt-web). GCP Cloud Run / Cloud SQL no se aplican. Host de Postgres = residual P-25.",
    )
    add_table(
        doc,
        ["Pieza", "Ahora (Vercel)", "Objetivo institucional (GCP, aplazado)"],
        [
            ["vt-web Next.js 15", "Encaje nativo. HTTPS → cookie puede llevar Secure", "Cloud Run"],
            ["vt-api NestJS", "No nativo. El Map de sesiones muere en serverless", "Cloud Run proceso largo"],
            ["PostgreSQL 18 + RLS", "No Cloud SQL. Host sin decidir (P-25)", "Cloud SQL sin IP pública, PITR"],
            ["Archivos", "VS-01 casi no usa. GCS aplazado", "GCS cuarentena + signed URL"],
            ["Secretos / WIF", "Variables de Vercel (cuando existan)", "Secret Manager + WIF"],
            ["IaC", "No apply", "OpenTofu staging/*.tf en el repo"],
        ],
        [4.2, 6.8, 5.8],
    )
    p(
        doc,
        "CONTRA de este recorte: si se publica solo la web contra una API local, la demo pública no cubre S-001..S-009. "
        "Si se publica también NestJS en Vercel sin store durable, cada cold start borra vt_sid. "
        "CODE-05 (o al menos un store de sesión fuera del proceso) deja de ser opcional para cualquier URL pública.",
        align="justify",
        italic=True,
    )

    # —— 13 ——
    doc.add_heading("13. Módulos transversales reutilizables", level=1)
    add_table(
        doc,
        ["Módulo", "Qué reutiliza", "Estado"],
        [
            ["Identidad canónica", "person + vt_identity + authentication_identity", "DDL 0001"],
            ["Tenants", "organization + membership + vista activa", "Implementado; falta ecosystem/unit"],
            ["RBAC/ABAC", "Policy Engine + RequestContext", "Guard parcial CODE-03"],
            ["Auditoría", "audit_event append-only + marca IA", "Schema sí; invocación HTTP incompleta (C-02)"],
            ["Archivos", "GCS + FileAsset", "Diseñado; sin código"],
            ["Notificaciones / webhooks / billing", "ADR-033 / B4 / EX-05", "No iniciar billing sin CR"],
            ["Reporting", "Dimensiones + small-N", "P-03 / P-16"],
        ],
        [4.2, 6.8, 5.8],
    )

    # —— 14 ——
    doc.add_heading("14. Estado de construcción (31-08-2026)", level=1)
    add_table(
        doc,
        ["Módulo", "Veredicto", "Hallazgo que viaja"],
        [
            ["F0–F2, F3, F4 documental", "APPROVE_WITH_FINDINGS", "P-02 acta G0; P-12 CI"],
            ["CODE-01 servicios", "APPROVE  7/7 vitest", "—"],
            ["CODE-02 Button", "WITH_FINDINGS", "P-20 Lucide (icono+badge)"],
            ["CODE-03 NestJS", "Código sí; HTTP tests no", "app.test.ts FIXME. Dominio 7/7 con Tx falso"],
            ["Tanda 1 UI", "Button + Input en packages/ui", "Textarea no existe. P-20 iconos"],
            ["CODE-04 vt-web", "Árbol sí; gate no en SESSION_STATE.gates_cerrados", "4 rutas. CTA a /needs/new inexistente. Smoke tautológico"],
            ["CODE-05 Auth0", "Ausente", "Comentario en middleware L.15; bloqueo A6"],
            ["CODE-06 CI", "P-11 / P-12", "cross-tenant como condición de merge"],
        ],
        [4.6, 5.4, 6.8],
    )

    # —— 15 ——
    doc.add_heading("15. Brechas priorizadas", level=1)
    add_table(
        doc,
        ["Pri.", "Brecha", "Siguiente acción"],
        [
            ["Crítica", "Deploy Vercel sin vercel.json y sin host de Postgres (P-25)", "No inventar Neon/Cloud SQL"],
            ["Crítica", "Map de sesión Nest incompatible con Vercel serverless", "Store durable o no desplegar vt-api aún"],
            ["Crítica", "Sin tenant Auth0 (A6)", "CODE-05; no bloquea un front estático/mock"],
            ["Alta", "CI ausente (P-12)", "Workflows; Vercel no sustituye cross-tenant.sql"],
            ["Alta", "api-types.ts a mano vs OpenAPI", "openapi-typescript en CI"],
            ["Alta", "Ley 21.719 (P-04) y Retention Matrix vacía", "Asesoría legal; no lo cierra el agente"],
            ["Media", "Cookie sin Secure; sesión sin TTL", "CODE-05; no Redis"],
            ["Media", "OTel no cableado", "E1-WP15"],
            ["Media", "199 P1 sin historia (P-10)", "No inventar US en este documento"],
        ],
        [2.2, 7.4, 7.2],
    )

    # —— 16 ——
    doc.add_heading("16. Hoja de ruta técnica", level=1)
    doc.add_heading("Horizonte 1 — Fundación (VS-01 en staging)", level=2)
    bullet(doc, "Vercel: conectar apps/web. No asumir que NestJS+Map sobreviven. Host de PG = P-25.")
    bullet(doc, "Cerrar Tanda 1 (Textarea → Select → Checkbox → Radio → Badge) con DoD de 7 puntos.")
    bullet(doc, "CODE-04 vt-web: ya WITH_FINDINGS (L-044); no reabrir salvo acta G-CODE-04.")
    bullet(doc, "CODE-05 Auth0 BFF: Secure, refresh en servidor, revalidación de membresía.")
    bullet(doc, "CODE-06: workflows, cross-tenant y check:contrast como checks de PR. Dockerfile.")
    doc.add_heading("Horizonte 2 — Endurecimiento", level=2)
    bullet(doc, "Cloud Armor, cuotas de IA, step-up, ensayos de restore (RPO/RTO medidos).")
    bullet(doc, "21.719 operacional: retención, ARCOP, mapa CL-2/CL-3. Pentest sobre build congelado.")
    bullet(doc, "Cerrar ADR-063 (embeddings / índice pgvector) antes del matching semántico.")
    doc.add_heading("Horizonte 3 — Post-GA", level=2)
    bullet(doc, "DR de región solo si los drills lo exigen. Search dedicado solo por métricas.")
    bullet(doc, "Gobierno de rampas de marca (P-19). Segunda región territorial sin reconstruir (PR-02).")

    # —— 17 ——
    doc.add_heading("17. Anexo §12 — decisiones que no se cambian sin ADR / CR-VT", level=1)
    for t in (
        "TypeScript end-to-end; ningún segundo runtime de backend.",
        "NestJS 10+ como framework HTTP de vt-api (ADR-068).",
        "PostgreSQL como System of Record con RLS FORCE y runtime sin BYPASSRLS (ADR-042/043).",
        "Auth0 autentica, VinculaTerritorio autoriza; tokens sensibles jamás en el JavaScript del navegador.",
        "El tenant se deriva de la identidad autenticada; todo organizationId del cliente se ignora (ADR-026, T2).",
        "Tokens.css de 3 capas como única fuente visual; contraste medido en CI.",
        "Sin Redis, sin vector-DB dedicada, sin Elasticsearch, sin Kubernetes en V1.0 (Baseline §69).",
        "Archivos siempre por cuarentena y signed URLs temporales (GCS).",
        "Monorepo pnpm/Turborepo con fronteras verificadas (ADR-001/022).",
        "La IA no ejecuta transiciones críticas sin humano; el retrieval respeta permisos pre y post.",
    ):
        bullet(doc, t)
    p(
        doc,
        "Aplazar el apply de GCP y publicar en Vercel «por el momento» no deroga este anexo. "
        "Sustituir PostgreSQL, NestJS o el BFF por un stack Vercel-only (p. ej. solo serverless sin RLS) sí exigiría ADR/CR-VT.",
        align="justify",
    )
    doc.add_heading("18. Fuentes", level=1)
    add_table(
        doc,
        ["Artefacto", "Ruta"],
        [
            ["DDL", "vinculaterritorio-repo/db/migrations/0001..0003"],
            ["Suite tenant", "vinculaterritorio-repo/db/tests/cross-tenant.sql"],
            ["Modelo lógico destilado", "data/modelo-logico.md"],
            ["MER draw.io", "data/DIAGRAMA_MER_VS01.drawio"],
            ["Escalabilidad", "data/ARQUITECTURA_ESCALABILIDAD.md"],
            ["Privacidad / 21.719", "data/privacidad.md"],
            ["Dimensiones", "data/dimensiones.md"],
            ["OpenAPI", "specs/001-vs01/contracts/openapi.yaml"],
            ["ADR citados", "vinculaterritorio-repo/docs/adr/ADR-001, 003, 026, 027, 042, 043, 045, 063, 068"],
            ["Figuras de este doc", "docs/stack-tecnologico/figures/"],
            ["Script de regeneración", "docs/stack-tecnologico/build_stack_docx.py"],
            ["Ledger", "gobernanza/LEDGER.md  L-025 (origen) · esta versión 31-08"],
        ],
        [5.4, 11.4],
    )

    doc.add_heading("Objeción CONTRA (queda textual)", level=2)
    p(
        doc,
        "v1.1 parecía un manual SaaS genérico y copió actas que el árbol desmiente (17/17, Secure, Drizzle, worker, RBAC real). "
        "v1.3: Vercel ahora, GCP aplazado. El Map de sesión no es deployable en λ. "
        "No se inventa el host de PostgreSQL.",
        "PolicyGuard no es ADR-027. Los tests que son expect(true) no son evidencia. "
        "Quien implemente contra un párrafo « NestJS listo para producción » y no contra need.service.ts + 0003_roles_rls.sql "
        "está construyendo otro producto.",
        align="justify",
        italic=True,
    )

    p(
        doc,
        "Fin del documento. Para regenerar:  py docs/stack-tecnologico/build_stack_docx.py",
        size=9,
        color=MUTED,
        italic=True,
    )

    cp = doc.core_properties
    cp.title = "VinculaTerritorio — Stack tecnológico SaaS v1.3"
    cp.author = "VinculaTerritorio · arquitectura"
    cp.subject = "Línea base de arquitectura, modelo de datos VS-01 y seguridad"
    cp.category = "Arquitectura"
    cp.keywords = "NestJS; PostgreSQL; RLS; Auth0; BFF; GCS; VS-01"
    cp.comments = "Regenerar con py docs/stack-tecnologico/build_stack_docx.py. Candado Anexo §12."

    try:
        doc.save(str(OUT_DOCX))
        print("wrote", OUT_DOCX, OUT_DOCX.stat().st_size)
    except PermissionError:
        alt = ROOT / "STACK_TECNOLOGICO_SAAS.v1.3.docx"
        doc.save(str(alt))
        print("ROOT locked (cierra el Word). wrote", alt, alt.stat().st_size)


if __name__ == "__main__":
    build()
