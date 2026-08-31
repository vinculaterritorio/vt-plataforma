"""Figuras PNG del stack (marca VT: brand-800 / accent-600). Solo evidencia DDL/ADR."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent / "figures"

BRAND_950 = (14, 29, 70)
BRAND_800 = (37, 62, 134)
BRAND_700 = (51, 82, 167)
BRAND_600 = (69, 105, 201)
BRAND_100 = (227, 240, 255)
BRAND_50 = (242, 249, 255)
ACCENT_700 = (141, 63, 0)
ACCENT_600 = (172, 85, 0)
ACCENT_100 = (255, 234, 218)
ACCENT_50 = (255, 245, 236)
NEUTRAL_950 = (30, 32, 37)
NEUTRAL_900 = (47, 50, 56)
NEUTRAL_700 = (84, 89, 98)
NEUTRAL_500 = (136, 142, 153)
NEUTRAL_300 = (201, 205, 214)
NEUTRAL_200 = (222, 225, 231)
NEUTRAL_100 = (239, 240, 243)
WHITE = (255, 255, 255)
SUCCESS_700 = (0, 107, 59)
SUCCESS_50 = (240, 252, 243)
DANGER_700 = (156, 41, 35)
DANGER_50 = (255, 243, 240)
INFO_700 = (0, 93, 155)
INFO_50 = (238, 250, 255)


def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    name = "segoeuib.ttf" if bold else "segoeui.ttf"
    path = Path(r"C:\Windows\Fonts") / name
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def _wrap(draw: ImageDraw.ImageDraw, text: str, font, max_w: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=font) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines or [""]


def _round(draw: ImageDraw.ImageDraw, xy, r: int, fill, outline=None, width: int = 1):
    draw.rounded_rectangle(xy, radius=r, fill=fill, outline=outline, width=width)


def _box(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    w: int,
    h: int,
    title: str,
    body: list[str],
    *,
    header=BRAND_800,
    fill=WHITE,
    title_size=15,
    body_size=12,
):
    _round(draw, (x, y, x + w, y + h), 10, fill=fill, outline=header, width=2)
    draw.rounded_rectangle((x, y, x + w, y + 36), radius=10, fill=header)
    draw.rectangle((x, y + 18, x + w, y + 36), fill=header)
    f_t = _font(title_size, True)
    f_b = _font(body_size)
    tw = draw.textlength(title, font=f_t)
    draw.text((x + (w - tw) / 2, y + 8), title, font=f_t, fill=WHITE)
    yy = y + 48
    for line in body:
        draw.text((x + 12, yy), line, font=f_b, fill=NEUTRAL_900)
        yy += 18


def _arrow(draw: ImageDraw.ImageDraw, x1, y1, x2, y2, color=BRAND_700, label=""):
    draw.line((x1, y1, x2, y2), fill=color, width=3)
    # simple chevron at end
    import math

    ang = math.atan2(y2 - y1, x2 - x1)
    s = 10
    p1 = (x2 - s * math.cos(ang - 0.5), y2 - s * math.sin(ang - 0.5))
    p2 = (x2 - s * math.cos(ang + 0.5), y2 - s * math.sin(ang + 0.5))
    draw.polygon([(x2, y2), p1, p2], fill=color)
    if label:
        f = _font(11)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2 - 14
        draw.text((mx, my), label, font=f, fill=NEUTRAL_700)


def _caption(draw, w, text):
    f = _font(13, True)
    draw.text((24, 16), text, font=f, fill=BRAND_950)


def fig_contexto(path: Path) -> None:
    img = Image.new("RGB", (1600, 780), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1600, "Figura 1 · Vista de contexto — quién usa qué (VS-01)")
    d.text(
        (24, 44),
        "Fuente: ADR-001 monolito modular · ADR-015/044 Auth0 · ADR-003 una sola BD por producto",
        font=_font(12),
        fill=NEUTRAL_700,
    )
    _box(
        d, 40, 160, 300, 240,
        "Actores VS-01",
        ["Gestor institucional", "  (universidad / empresa)", "Gestor regional (GORE)", "Secretaría Técnica (P-05)", "", "Roles DDL: gestor_*", "Mock API usa member/admin"],
        header=NEUTRAL_900,
    )
    _box(
        d, 420, 150, 420, 260,
        "VinculaTerritorio  VS-01",
        ["Necesidad territorial (need)", "IA estructura; persona decide", "Conversión a desafío (challenge)", "Auditoría append-only", "Ñuble / Biobío · un producto", "Matching y M10 = FUERA"],
        header=BRAND_800,
        fill=BRAND_50,
    )
    _box(d, 940, 80, 280, 140, "Auth0", ["OIDC + PKCE", "Autentica; no autoriza", "CODE-05 (hoy: mock)"], header=INFO_700, fill=INFO_50)
    _box(d, 1280, 80, 280, 140, "Cloud SQL", ["PostgreSQL 18  objetivo", "RLS FORCE", "AHORA: no se usa GCP"], header=SUCCESS_700, fill=SUCCESS_50)
    _box(d, 940, 280, 280, 140, "Cloud Storage", ["GCS · cuarentena", "Signed URLs", "Decidido; sin código VS-01"], header=ACCENT_700, fill=ACCENT_50)
    _box(d, 1280, 280, 280, 140, "IA (HITL)", ["Orchestration Layer", "Propone; persona decide", "Mock en VS-01"], header=ACCENT_700, fill=ACCENT_50)
    _arrow(d, 320, 280, 420, 280)
    _arrow(d, 820, 200, 940, 150, label="login")
    _arrow(d, 820, 240, 1280, 150, BRAND_700)
    d.text((1040, 228), "SQL + RLS", font=_font(11), fill=NEUTRAL_700)
    _arrow(d, 820, 340, 940, 340, ACCENT_700, "archivos")
    d.text(
        (40, 700),
        "Fuera de V1.0: microservicios, Redis, DuckDB, S3, Kubernetes, BD por tenant o por módulo.",
        font=_font(13),
        fill=DANGER_700,
    )
    img.save(path, "PNG", dpi=(144, 144))


def fig_contenedores(path: Path) -> None:
    img = Image.new("RGB", (1680, 920), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1680, "Figura 2 · Contenedores de runtime (ADR-001)")
    d.text((24, 44), "Un despliegue de web, uno de API, uno de worker. Fronteras vía @vt/contracts.", font=_font(12), fill=NEUTRAL_700)

    _box(d, 40, 90, 360, 220, "Navegador", ["apps/web Next.js 15", "Rutas: /  /needs  /needs/[id]", "  /challenges  (no hay /needs/new)", "Cookie vt_sid credentials:include", "Cero JWT en localStorage"], header=NEUTRAL_900)
    _box(d, 480, 90, 400, 220, "vt-web  CODE-04", ["Mi trabajo · Necesidades", "Detalle need + auditoría", "Desafíos (página existe)", "CTA «Registrar necesidad»", "apunta a ruta inexistente"], header=BRAND_800, fill=BRAND_50)
    _box(d, 960, 90, 420, 240, "vt-api  NestJS 10+", ["Prefix /api/v1  (main.ts)", "Cookie mock user-1 / org-1", "need.service: 7 tests reales", "app.test.ts: 10× expect(true)", "Demo src/demo = arnés"], header=BRAND_800, fill=BRAND_50)
    _box(d, 1440, 90, 200, 220, "vt-worker", ["ADR-001 lo nombra", "NO hay apps/worker", "Outbox = B-07", "No inventar el servicio"], header=NEUTRAL_700, fill=NEUTRAL_100)

    _arrow(d, 400, 190, 480, 190, label="HTTPS")
    _arrow(d, 880, 190, 960, 190, label="OpenAPI")

    _box(d, 80, 420, 460, 220, "PostgreSQL 18  (SoR)", ["DDL 0001–0003 en el repo", "Host AHORA: no Cloud SQL", "P-25: ¿dónde corre el PG?", "pgvector: ADR-063, NO en DDL", "Suite SQL: cross-tenant.sql"], header=SUCCESS_700, fill=SUCCESS_50)
    _box(d, 600, 420, 360, 220, "Identidad", ["Auth0 (objetivo CODE-05)", "Hoy: Map + cookie mock", "membership.role + vigencia", "Vista active_membership"], header=INFO_700, fill=INFO_50)
    _box(d, 1020, 420, 320, 220, "Objetos  GCS", ["Cuarentena → magic bytes", "Escaneo → signed URL", "Nunca público permanente", "VS-01 casi no usa archivos"], header=ACCENT_700, fill=ACCENT_50)
    _box(d, 1400, 420, 240, 220, "Ops  ahora", ["Deploy: Vercel", "No Cloud Run", "No hay vercel.json", "GCP IaC: no apply"], header=NEUTRAL_900, fill=NEUTRAL_100)

    d.line((1170, 310, 1170, 370), fill=BRAND_700, width=3)
    d.line((310, 370, 1170, 370), fill=BRAND_700, width=3)
    d.line((310, 370, 310, 420), fill=BRAND_700, width=3)
    d.text((640, 348), "withTenantContext + RLS", font=_font(12, True), fill=BRAND_700)
    d.text((40, 680), "CI ausente (.github/workflows) = P-12. Suite cross-tenant existe en db/tests/ pero no corre sola.", font=_font(13), fill=NEUTRAL_700)
    img.save(path, "PNG", dpi=(144, 144))


def _h(d, x1, x2, y, color=BRAND_700):
    d.line((x1, y, x2, y), fill=color, width=3)


def _v(d, x, y1, y2, color=BRAND_700):
    d.line((x, y1, x, y2), fill=color, width=3)


def fig_mer(path: Path) -> None:
    img = Image.new("RGB", (2000, 1220), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 2000, "Figura 3 · MER VS-01 — solo entidades que el DDL crea (0001–0003)")
    d.text(
        (24, 42),
        "8 tablas + vista active_membership. Cero columnas inventadas. Cobre = tenant. Azul = identidad. Grafito = auditoría append-only.",
        font=_font(12),
        fill=NEUTRAL_700,
    )

    def ent(x, y, w, h, title, fields, header, fill):
        _round(d, (x, y, x + w, y + h), 8, fill=fill, outline=header, width=2)
        d.rectangle((x, y, x + w, y + 32), fill=header)
        d.text((x + 10, y + 7), title, font=_font(14, True), fill=WHITE)
        yy = y + 40
        for f in fields:
            d.text((x + 10, yy), f, font=_font(12), fill=NEUTRAL_900)
            yy += 18

    # Fila identidad
    ent(60, 88, 260, 148, "PERSON", ["id  uuid PK", "full_name  text  PII", "created_at", "deactivated_at?"], BRAND_800, BRAND_50)
    ent(420, 88, 300, 148, "VT_IDENTITY", ["id  uuid PK", "person_id  FK UNIQUE", "created_at", "Canónica  ADR-045"], BRAND_800, BRAND_50)
    ent(820, 88, 360, 168, "AUTHENTICATION_IDENTITY", ["id  uuid PK", "vt_identity_id  FK", "provider · subject", "UNIQUE(provider, subject)", "email  PII?  ·  verified"], BRAND_800, BRAND_50)
    ent(1280, 88, 360, 188, "ORGANIZATION  tenant", ["id  uuid PK  discriminador", "legal_name", "kind  univ | empresa | estado", "ecosystem_id  uuid SIN FK", "⚠ B-01: no existe ecosystem"], ACCENT_700, ACCENT_50)

    _h(d, 320, 420, 162)
    d.text((348, 140), "1:1", font=_font(12, True), fill=BRAND_700)
    _h(d, 720, 820, 162)
    d.text((748, 140), "1:N", font=_font(12, True), fill=BRAND_700)

    # Membresía
    ent(420, 330, 340, 188, "MEMBERSHIP", ["id  uuid PK", "vt_identity_id  FK", "organization_id  FK", "role · status · vigencia", "UNIQUE(identity, org, role)"], BRAND_700, BRAND_50)
    ent(1280, 330, 360, 148, "VIEW active_membership", ["status = active", "valid_from ≤ now()", "valid_until vacío o futuro", "Únicas que habilitan contexto"], INFO_700, INFO_50)

    _v(d, 570, 236, 330)
    d.text((582, 270), "1:N", font=_font(12, True), fill=BRAND_700)
    _h(d, 760, 1280, 424)
    d.text((880, 400), "N:1  organization_id", font=_font(12, True), fill=ACCENT_700)
    _v(d, 1460, 276, 330)

    # Dominio
    ent(60, 600, 400, 268, "NEED  RLS FORCE", ["id  uuid PK", "organization_id  FK  T", "created_by  FK → vt_identity", "title · description", "original_text  (IA no lo pisa)", "territory  texto libre  B-02", "status / visibility", "INDEX (organization_id, status)"], SUCCESS_700, SUCCESS_50)
    ent(520, 600, 400, 268, "CHALLENGE  RLS FORCE", ["id  uuid PK", "organization_id  FK  T", "need_id  FK nullable", "created_by  FK", "title · objective · scope", "status / visibility", "INDEX (org, status) (need_id)"], SUCCESS_700, SUCCESS_50)
    ent(980, 600, 500, 268, "AUDIT_EVENT  RLS FORCE", ["id  bigserial PK", "organization_id  FK  T", "actor_identity  FK?", "event_type · subject_*", "performed_by_ai  HITL", "detail jsonb  solo IDs (PII prohibido)", "GRANT SELECT+INSERT  (sin UPD/DEL)"], NEUTRAL_900, NEUTRAL_100)

    _h(d, 460, 520, 734)
    d.text((462, 710), "0..1", font=_font(12, True), fill=SUCCESS_700)

    # Bus de tenant
    _v(d, 1460, 478, 560, ACCENT_700)
    _h(d, 260, 1460, 560, ACCENT_700)
    _v(d, 260, 560, 600, ACCENT_700)
    _v(d, 720, 560, 600, ACCENT_700)
    _v(d, 1230, 560, 600, ACCENT_700)
    d.text((760, 536), "organization_id  (RLS FORCE en need, challenge, audit_event)", font=_font(13, True), fill=ACCENT_700)

    d.rectangle((40, 1100, 1960, 1188), fill=NEUTRAL_100)
    d.text((56, 1114), "No están en el DDL (no dibujarlas como si existieran): ecosystem · unit · session · file_asset · indicator_* · outbox.", font=_font(14, True), fill=NEUTRAL_900)
    d.text((56, 1144), "need→challenge: 0..1 (need_id nullable). Un desafío puede nacer sin necesidad (VT-M03-RF-003). created_by en need/challenge apunta a vt_identity.", font=_font(13), fill=NEUTRAL_700)
    img.save(path, "PNG", dpi=(144, 144))


def fig_rls(path: Path) -> None:
    img = Image.new("RGB", (1680, 720), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1680, "Figura 4 · Defensa en profundidad — el tenant no viaja del cliente")
    d.text((24, 44), "ADR-026 RequestContext · ADR-027 policy · ADR-042 RLS FORCE · ADR-043 runtime NOBYPASSRLS", font=_font(12), fill=NEUTRAL_700)

    layers = [
        (40, "1. Navegador", "Cookie vt_sid HttpOnly\nSameSite=Lax  (sin Secure hoy)\nCero organizationId en el body\ncomo autoridad", BRAND_800, BRAND_50),
        (360, "2. RequestContext", "Middleware lee el Map\nNO consulta membership DDL\norganizationId del mock\nJamás del payload", BRAND_700, BRAND_50),
        (680, "3. PolicyGuard", "4 acciones si hay sesión\nneed/challenge create|view\nNO lee membership.role\nABAC de objeto: ausente", ACCENT_700, ACCENT_50),
        (1000, "4. withTenantContext", "set_config(vt.organization_id,\n  org, true)  local a la TX\nSi NULL → 0 filas\nFallo seguro", SUCCESS_700, SUCCESS_50),
        (1320, "5. RLS FORCE", "USING + WITH CHECK\norganization_id = vt_current_org()\nvt_app_runtime sin BYPASSRLS\nSuite SQL 8/8", NEUTRAL_900, NEUTRAL_100),
    ]
    for x, title, body, header, fill in layers:
        lines = body.split("\n")
        _box(d, x, 100, 300, 280, title, lines, header=header, fill=fill, title_size=14, body_size=13)
    for x in (340, 660, 980, 1300):
        _arrow(d, x, 240, x + 20, 240)
    d.rectangle((40, 430, 1640, 560), fill=DANGER_50, outline=DANGER_700, width=2)
    d.text((56, 448), "Ataque que el diseño rechaza (T2 / VT-TST-VS01-013): POST /needs con organizationId de otra org en el JSON.", font=_font(14, True), fill=DANGER_700)
    d.text((56, 480), "El servicio toma el tenant del RequestContext. La fila nace en la org de la sesión. RLS impide escribir otra. Dos fallos harían falta para una fuga.", font=_font(13), fill=NEUTRAL_900)
    d.text((56, 512), "Hoy (CODE-03): cookie mock. Objetivo (CODE-05): Auth0 + BFF; la cadena 2–5 no cambia.", font=_font(13), fill=NEUTRAL_700)
    img.save(path, "PNG", dpi=(144, 144))


def fig_sesion(path: Path) -> None:
    img = Image.new("RGB", (1680, 820), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1680, "Figura 5 · Sesión: lo que opera hoy frente a S-001 / CODE-05")
    _box(
        d, 40, 80, 760, 680,
        "HOY — mock CODE-03  (no producción)",
        [
            "Cookie: vt_sid  (UUID)",
            "Flags: HttpOnly · SameSite=Lax",
            "Secure: AUSENTE  (línea 88 controller)",
            "Store: Map en el proceso Node",
            "TTL / refresh: no hay  (no es Redis)",
            "Mock: user-1 / org-1 / role=member",
            "DDL pide gestor_institucional/regional",
            "OpenAPI: cookie BFF, no bearer",
            "",
            "Sirve para: T2, PolicyGuard, demo",
            "No sirve para: staging con usuarios reales",
            "",
            "Tabla session: no existe (B-09)",
        ],
        header=NEUTRAL_900,
        fill=NEUTRAL_100,
        body_size=15,
        title_size=16,
    )
    _box(
        d, 880, 80, 760, 680,
        "OBJETIVO — Auth0 BFF  CODE-05",
        [
            "OIDC Authorization Code + PKCE",
            "Tokens viven en el BFF, nunca en JS",
            "Refresh lo hace el servidor contra Auth0",
            "Cookie Secure + HttpOnly + SameSite",
            "Revalidar membresía en cada request",
            "Revocación ~ inmediata (ADR-026)",
            "Contexto NO va dentro del JWT",
            "",
            "Auth0 autentica. VT autoriza (ADR-027).",
            "Store: sesión de servidor (no Redis)",
            "Redis sigue rechazado (Baseline §69)",
            "",
            "Bloqueo A6: tenant Auth0 de gobernanza",
        ],
        header=SUCCESS_700,
        fill=SUCCESS_50,
        body_size=15,
        title_size=16,
    )
    img.save(path, "PNG", dpi=(144, 144))


def fig_almacenes(path: Path) -> None:
    img = Image.new("RGB", (1680, 640), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1680, "Figura 6 · Dónde vive cada clase de dato")
    _box(d, 40, 90, 500, 420, "OLTP  PostgreSQL 18", ["Identidad, membresías", "Need / Challenge", "audit_event", "RLS + pgcrypto", "Una sola BD (ADR-001)", "pgvector: plan, no migración"], header=SUCCESS_700, fill=SUCCESS_50, body_size=16, title_size=16)
    _box(d, 580, 90, 500, 420, "Objetos  GCS", ["Evidencias / documentos", "Cuarentena + signed URL", "No es el system of record", "No Azure Blob · no S3", "Sin tabla file en VS-01"], header=ACCENT_700, fill=ACCENT_50, body_size=16, title_size=16)
    _box(d, 1120, 90, 520, 420, "Sesión  no es una BD de producto", ["Hoy: memoria de proceso", "Prod: cookie opaca + BFF", "No tabla session (B-09)", "No Redis session store", "Métricas de login → audit_event"], header=NEUTRAL_900, fill=NEUTRAL_100, body_size=16, title_size=16)
    img.save(path, "PNG", dpi=(144, 144))


def fig_despliegue(path: Path) -> None:
    img = Image.new("RGB", (1680, 720), WHITE)
    d = ImageDraw.Draw(img)
    _caption(d, 1680, "Figura 7 · Despliegue AHORA (Vercel) vs objetivo institucional (GCP)")
    d.text(
        (24, 44),
        "Dueño 31-08: solo Vercel por el momento. No hay vercel.json en el repo. IaC GCP (staging/*.tf) no se aplica.",
        font=_font(12),
        fill=NEUTRAL_700,
    )
    _box(
        d, 40, 90, 520, 280,
        "Ahora — Vercel",
        [
            "vt-web Next.js 15  (encaje nativo)",
            "Cero vercel.json todavía",
            "Cookie Secure sí aplica (HTTPS)",
            "Map de sesión Nest NO sobrevive",
            "  (serverless / instancias efímeras)",
        ],
        header=BRAND_800,
        fill=BRAND_50,
        body_size=14,
        title_size=16,
    )
    _box(
        d, 580, 90, 500, 280,
        "Ahora — no GCP",
        [
            "Cloud Run: no",
            "Cloud SQL: no",
            "GCS / Secret Manager: no",
            "OpenTofu staging: archivo, no apply",
            "A5 deja de bloquear la demo web",
        ],
        header=ACCENT_700,
        fill=ACCENT_50,
        body_size=14,
        title_size=16,
    )
    _box(
        d, 1100, 90, 540, 280,
        "Sigue abierto (P-25 residual)",
        [
            "¿Dónde corre PostgreSQL 18 + RLS?",
            "  (no Cloud SQL; no inventar Neon)",
            "¿vt-api NestJS en Vercel o solo web?",
            "Map in-process incompatible con λ",
            "GCP permanece objetivo, no se borra",
        ],
        header=NEUTRAL_900,
        fill=NEUTRAL_100,
        body_size=14,
        title_size=16,
    )
    d.text(
        (40, 400),
        "Objetivo institucional (no ahora): GitHub → Cloud Run + Cloud SQL PG18 + GCS. El Anexo §12 no se deroga; se aplaza el apply.",
        font=_font(14),
        fill=NEUTRAL_900,
    )
    d.text(
        (40, 440),
        "CONTRA: publicar NestJS con mockSessions Map en Vercel pierde la cookie al reciclar la función. CODE-05 o store durable dejan de ser «después».",
        font=_font(13),
        fill=DANGER_700,
    )
    img.save(path, "PNG", dpi=(144, 144))


def render_all() -> list[Path]:
    OUT.mkdir(parents=True, exist_ok=True)
    files = [
        ("fig-01-contexto.png", fig_contexto),
        ("fig-02-contenedores.png", fig_contenedores),
        ("fig-03-mer.png", fig_mer),
        ("fig-04-rls.png", fig_rls),
        ("fig-05-sesion.png", fig_sesion),
        ("fig-06-almacenes.png", fig_almacenes),
        ("fig-07-despliegue.png", fig_despliegue),
    ]
    paths = []
    for name, fn in files:
        p = OUT / name
        fn(p)
        paths.append(p)
    return paths


if __name__ == "__main__":
    for p in render_all():
        print(p, p.stat().st_size)
