# Cola humana go-live — desde G-V1.0-READINESS (2026-09-15)

El agente **no responde** estas preguntas. Solo impactan el cierre V1.0.

| ID | Tema | Impacto go-live | Estado medido 15-09 |
|---|---|---|---|
| **#94** | Facturación GitHub Actions | Sin jobs reales la suite autoritativa no corre en CI | OPEN — runs ~3s, steps=[] |
| **P-11 / P-23** | GitHub Team / branch protection | `gh api …/protection` → 403 Pro | Bloqueado presupuesto |
| **#95** | Rotar `GEMINI_API_KEY` (+ historial `SUPABASE_JWT_SECRET`, `AUTH0_CLIENT_SECRET`) | Secretos vivos en git history | OPEN — redactado, **no** rotado |
| **A6** | Auth0 tenant definitivo | MFA / IdP de producción | Google cubre ingreso; Auth0 humano |
| **P-05** | Visibilidad Secretaría Técnica | Producto ST incompleto a propósito | OPEN |
| **P-26** | GORE/CORFO/SERCOTEC como org | No seed; alta manual | OPEN |
| **P-03 / P-16** | Dueño BI / umbrales small-N | Comparativas M10 | OPEN |
| **H-2** | Rotar secret Google Cloud Console | Si filtró client secret | OPEN si aplica |
| **#67** | Smoke autenticado vs producción | Cert E2E prod imposible sin vt_sid | OPEN |
| **P-20** | Ratificar Lucide | Código ya depende de lucide-react | De facto tomado; issue mide atrasado |

## Acciones pedidas al dueño (esta semana)

1. Resolver **#94** (billing Actions) o aceptar CI solo local hasta entonces.
2. Acreditar rotación **#95** (nueva clave Gemini en Vercel/Railway + ledger).
3. Decidir **P-11** (Team) o documentar merge sin protection como riesgo aceptado.
4. Agenda A6 / MFA si V1.0 exige segundo factor.

Fuente: [G-V1.0-READINESS.md](G-V1.0-READINESS.md).
