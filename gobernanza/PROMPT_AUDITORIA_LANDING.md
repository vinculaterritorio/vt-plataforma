# PROMPT — Auditoría VinculaTerritorio Landing (VT-01, VT-02)

**Estado:** 14/16 issues completados en vt-plataforma. **Pendientes:** 2 issues en vt-landing repo (separado).

**Objetivo:** Resolver VT-01 y VT-02 en repositorio `vt-landing`.

---

## Contexto

**Auditoría Integral 2026-09-25** identificó 16 hallazgos de seguridad, accesibilidad y UX:
- **P0/P1 (Seguridad crítica):** 4 issues → RESUELTOS (VT-06, VT-03, VT-07, VT-08)
- **P2 (Media):** 6 issues → RESUELTOS (VT-05, VT-04, VT-10, VT-14, VT-15, y 1 en landing)
- **P3 (Menor/UX):** 6 issues → RESUELTOS (VT-09, VT-11, VT-12, VT-13, VT-16, y 1 en landing)

**Repo actual:** `F:\Code\VT` = `vt-plataforma` (apps/api, apps/web).  
**Repo faltante:** `vt-landing` (sitio público/marketing — NO está en `F:\Code\VT`).

---

## VT-01: Alt Text en Imágenes (Landing) — P3

**Problema:**  
Las imágenes en el sitio landing (hero, features, testimonios) carecen de `alt` text accesible.  
Violación: WCAG 2.2 Level A (1.1.1 Non-text Content).

**Resolución:**
1. Localizar todas las etiquetas `<img>` en `vt-landing/src/`.
2. Agregar `alt` text descriptivo a cada imagen:
   - Hero: `alt="VinculaTerritorio — plataforma de vinculación territorial"`
   - Features: `alt="[nombre feature]"` (ej. `alt="Gestión de necesidades territoriales"`)
   - Testimonios: `alt="Testimonio de [nombre/rol]"` (si la imagen es de persona)
3. Para imágenes decorativas (gradientes, patrones): `alt=""` (aria-hidden implícito).
4. Verificar con axe DevTools: 0 violations WCAG 2.2 Level A.
5. Commit: `fix: VT-01 — Alt text en imágenes (A11y/P3)`
6. Actualizar LEDGER: entrada con fecha, commit hash, archivos tocados.

**Criterios de aceptación:**
- ✅ Todo `<img>` tiene `alt` o es `alt=""` con justificación
- ✅ `alt` es descriptivo, no repetitivo ("imagen" × × )
- ✅ axe scan: 0 violations WCAG 2.2 A
- ✅ Merged a main de vt-landing

---

## VT-02: SEO Routing / Canonical Links (Landing) — P2

**Problema:**  
Las URLs del sitio landing no tienen `<link rel="canonical">` (duplicate content risk).  
Rutas como `/features`, `/about`, `/contact` podrían indexarse duplicadas si no hay canonical.  
Violación: SEO best practice (Google Crawler preferencia).

**Resolución:**
1. Identifica el dominio canonical (ej. `https://www.vinculaterritorio.cl/`).
2. En cada página (Next.js: `layout.tsx` o página individual):
   ```tsx
   <link rel="canonical" href={`https://www.vinculaterritorio.cl${pathname}`} />
   ```
3. Para páginas dinámicas (ej. `/blog/[slug]`): usar `getCanonical(slug)` en metadata.
4. Meta tags adicionales:
   - `og:url` = canonical URL
   - `og:type` = "website" (default)
   - `og:site_name` = "VinculaTerritorio"
5. Verificar con `next build` y herramienta SEO (Lighthouse, SEMrush audit).
6. Commit: `fix: VT-02 — Canonical links y meta SEO (P2)`
7. Actualizar LEDGER.

**Criterios de aceptación:**
- ✅ Todas las páginas tienen `<link rel="canonical">`
- ✅ Canonical apunta a URL correcta (https, sin parámetros de sesión)
- ✅ `og:url` = canonical en páginas compartibles
- ✅ Lighthouse SEO score ≥ 90
- ✅ Merged a main de vt-landing

---

## Ejecución

**Orden:** VT-01 → VT-02 (sin pausa, `/loop` dinámico).

**Por cada issue:**
1. Crear rama `fix/vt-NN-<descripción>`
2. Implementar cambios
3. Verificar: `pnpm verify`, axe (VT-01), Lighthouse (VT-02)
4. Commit con mensaje claro
5. Merge a main
6. Actualizar LEDGER con L-### nueva entrada

**Protocolo L4:** OBSERVE → RETRIEVE (lecciones en `docs/agent-memory/`) → PLAN → EXECUTE → VERIFY → LEARN.

**Final:** Todos 16 issues en LEDGER, main actualizado, repositorio limpio.

---

## Notas Técnicas

- **Next.js metadata:** En `layout.tsx` usar `generateMetadata()` o `Metadata` export.
- **Rutas dinámicas:** `usePathname()` en componente client para canonical dinámico.
- **Testing A11y:** axe DevTools (Chrome ext), también `pnpm run test:a11y` si existe.
- **SEO Audit:** Google Search Console + Lighthouse CI.

---

## Contacto / Escaladas

Si faltan datos (dominio vivo, estructura repo vt-landing) o surge bloqueo:
1. Revisar `vt-landing` README.md
2. Consultar `.env.example` para URLs de producción
3. Registrar hallazgo en LEDGER con L-### nueva (problema, no solución)

**Fin de prompt.** Proceder con VT-01 inmediatamente tras lectura.
