# vt-web — Frontend SaaS

React/TypeScript application consuming VinculaTerritorio API (CODE-03).

## Quick start

```bash
# Install dependencies
pnpm install

# Run dev server
pnpm dev

# Build
pnpm build

# Type check
pnpm typecheck

# Tests
pnpm test
```

Visit `http://localhost:3000`.

## Architecture

**Tech stack:** Next.js 15 (App Router), React 19, TypeScript, CSS Modules.

**Token system:** Uses `@vt/ui` package (`packages/ui/src/styles/tokens.css`). No literal colors; all values from `var(--vt-*)` tokens.

### Directories

- `src/app/` — Next.js App Router pages + layouts
- `src/components/` — React components + CSS modules
- `src/services/` — API client (OpenAPI contracts S-001..S-009)
- `src/contexts/` — React context providers (SessionContext)
- `src/styles/` — Global styles
- `src/__tests__/` — Vitest tests

## Key features

### S-001 Authentication & Session
- Cookie-based BFF (vt_sid, HttpOnly, Secure, SameSite)
- SessionContext manages auth state
- No bearer tokens in localStorage

### S-003 Context switching
- ContextSwitcher modal (WF-02)
- Revalidates membership server-side
- Disables revoked memberships

### S-004/S-005 My Work & Needs
- NeedsList component (table + card view responsive)
- Draft needs visible only to own organization (RLS)
- Create/update need routes

### S-006 IA HITL
- AI suggestion panel distinguishes original from suggestion (TBD: full implementation)
- Apply/edit/discard tracking

### S-008 Audit trail
- AuditTable component shows business events
- Append-only; no technical logs or user free text

## Responsive design

- **1440px:** Desktop (sidebar nav visible)
- **1024px:** Tablet (sidebar collapses)
- **390px:** Mobile (bottom nav, single column, 44px+ touch targets)

CSS tokens override density on mobile: `--vt-density-row: 48px` (comfort enforced).

## Accessibility

- WCAG 2.2 AA: 4.5:1 text, 3:1 control borders
- Fully keyboard operable (Tab, Enter, Escape)
- Focus ring visible on all interactive elements (`:focus-visible`)
- Color never sole indicator of state (text + form + icon)
- Respects `prefers-reduced-motion: reduce`

## Styling rules

**INVARIANT:** Cero literales de color. Cero `--vt-p-*` en componentes.

Only consume:
- `--vt-sem-*` (semantic)
- `--vt-space-*` (spacing)
- `--vt-radius-*` (border-radius)
- `--vt-font-*` (typography)
- `--vt-motion-*`, `--vt-ease-*` (animation)
- `--vt-density-*` (density: row, control, cell-y, cell-x, stack)

## API contracts

All endpoints under `/api/v1/`:

- `GET /session` — Current identity + active context (S-001/S-002/S-003)
- `GET /contexts` — Available memberships (S-003)
- `POST /contexts/actions/activate` — Switch context (S-003)
- `GET /needs` — List needs (S-004/S-005, RLS)
- `POST /needs` — Create need (S-005)
- `GET /needs/{id}` — Need detail (S-005)
- `PATCH /needs/{id}` — Save draft (S-005)
- `POST /needs/{id}/actions/structure-with-ai` — AI suggestions (S-006)
- `POST /needs/{id}/actions/apply-suggestion` — Apply suggestion (S-006)
- `POST /needs/{id}/actions/convert` — Convert to challenge (S-007)
- `GET /audit/{subjectType}/{subjectId}` — Audit trail (S-008)

See `specs/001-vs01/contracts/openapi.yaml` for full schema.

## Data & Privacy

- Multi-tenancy: RLS enforced on all endpoints
- No PII in logs or audit trails
- Passwords never stored/transmitted (Auth0)
- Audit events: only IDs, codes, timestamps; never user free text

## Next steps (CODE-05 onwards)

- [ ] Auth0 integration (S-001 real implementation)
- [ ] Create need form (WF-04 full flow)
- [ ] Conversion stepper (WF-08, 7 steps)
- [ ] IA provider adapter (mock → real in S-006)
- [ ] Admin dashboard for Secretaría Técnica (UI-09, P-05 decision pending)

## References

- Spec: `specs/001-vs01/spec.md` (S-001..S-009)
- Design: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html`
- Build plan: `specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md` (Tandas 0–5)
- CLAUDE.md (this repo): invariants, accessibility, product rules
