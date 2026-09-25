# VT-Landing — Hallazgos de Auditoría y Resolución

**Fecha:** 2026-09-25  
**Auditoría:** Seguridad, Accesibilidad, UX integral — VinculaTerritorio VS-01  
**Estado:** 2 issues pendientes en repo vt-landing (separado de vt-plataforma)

---

## Resumen Ejecutivo

De 16 hallazgos identificados en la auditoría:
- ✅ **14 resueltos** en vt-plataforma (vt-api, vt-web)
- ⏳ **2 pendientes** en vt-landing (sitio público/marketing)

| Issue | Título | Severidad | Repo | Estado |
|-------|--------|-----------|------|--------|
| VT-01 | Alt text en imágenes | P3 | vt-landing | ⏳ Pendiente |
| VT-02 | SEO routing / Canonical links | P2 | vt-landing | ⏳ Pendiente |

---

## VT-01: Alt Text en Imágenes (P3 — Accesibilidad)

### Problema
Las imágenes del sitio landing carecen de atributo `alt`, impidiendo que personas con discapacidad visual accedan al contenido visual.

**Impacto:**
- WCAG 2.2 Level A violation (1.1.1 Non-text Content)
- Lectores de pantalla no informan sobre imágenes
- SEO: motores de búsqueda no indexan contenido de imágenes

**Ubicaciones afectadas:**
- Hero section (banner principal)
- Sección Features/Capacidades
- Testimonios (si incluye fotos)
- Iconografía (si no es puramente decorativa)

### Solución
1. **Inventariar:** Localizar todas las etiquetas `<img>` en `src/app/`, `src/components/`
2. **Agregar alt text descriptivo:**
   ```jsx
   // ❌ Antes
   <img src="/hero.png" />
   
   // ✅ Después
   <img 
     src="/hero.png" 
     alt="VinculaTerritorio — plataforma de vinculación territorial en Chile"
   />
   ```
3. **Para decorativos (gradientes, separadores):**
   ```jsx
   <img src="/separator.svg" alt="" aria-hidden="true" />
   ```
4. **Verificar:**
   ```bash
   pnpm run test:a11y  # Si existe
   # O usar axe DevTools en Chrome
   ```

### Criterios de Aceptación
- ✅ 100% de `<img>` tags tienen `alt`
- ✅ `alt` text es descriptivo (20-125 caracteres, no "imagen" × )
- ✅ Imágenes decorativas tienen `alt=""` + `aria-hidden="true"`
- ✅ axe DevTools: 0 violations en WCAG 2.2 Level A
- ✅ Lighthouse Accessibility score ≥ 90

### Implementación
**Branch:** `fix/vt-01-alt-text`  
**Commit:** `fix: VT-01 — Alt text en imágenes (A11y/P3)`  
**Archivos a tocar:**
- `src/app/layout.tsx` (si hay imágenes globales)
- `src/components/*` (componentes con imágenes)
- `src/app/*/page.tsx` (páginas con hero/features/testimonios)

---

## VT-02: SEO Routing / Canonical Links (P2 — SEO)

### Problema
El sitio landing no implementa `<link rel="canonical">` en sus páginas, exponiendo riesgo de indexación duplicada en buscadores. URLs como:
- `https://www.vinculaterritorio.cl/features`
- `https://vinculaterritorio.cl/features` (sin www)
- `https://www.vinculaterritorio.cl/features?utm_source=...` (parámetros de tracking)

Podrían ser indexadas como contenido distinto, diluyendo SEO authority.

**Impacto:**
- Google puede indexar múltiples versiones del mismo contenido
- Fragmentación de backlinks
- SEO score deprecado (Lighthouse SEO < 90)

### Solución
1. **Definir dominio canonical:**
   ```
   NEXT_PUBLIC_CANONICAL_URL=https://www.vinculaterritorio.cl
   ```
   (verificar con dominio real en `.env.production`)

2. **Agregar canonical a todas las páginas:**
   ```jsx
   // src/app/layout.tsx
   import { usePathname } from 'next/navigation';
   
   export const metadata = {
     metadataBase: new URL('https://www.vinculaterritorio.cl'),
   };
   
   // En cada página o layout:
   export async function generateMetadata() {
     return {
       title: '...',
       description: '...',
       alternates: {
         canonical: `https://www.vinculaterritorio.cl${pathname}`
       }
     };
   }
   ```

3. **Open Graph (para redes sociales):**
   ```jsx
   og: {
     url: `https://www.vinculaterritorio.cl${pathname}`,
     type: 'website',
     siteName: 'VinculaTerritorio',
   }
   ```

4. **Verificar:**
   ```bash
   next build
   # Inspeccionar HTML generado: buscar <link rel="canonical">
   pnpm run lighthouse  # Si existe, verificar SEO score
   ```

### Criterios de Aceptación
- ✅ Todas las páginas tienen `<link rel="canonical">`
- ✅ Canonical URL correcta (https, sin tracking params)
- ✅ `og:url` = canonical en Open Graph
- ✅ Lighthouse SEO score ≥ 90
- ✅ Google Search Console: 0 "Duplicate without user-selected canonical"

### Implementación
**Branch:** `fix/vt-02-canonical-seo`  
**Commit:** `fix: VT-02 — Canonical links y meta SEO (P2)`  
**Archivos a tocar:**
- `src/app/layout.tsx` (metadata base)
- `src/app/*/layout.tsx` y `page.tsx` (per-page metadata)
- `.env.example`, `.env.production` (dominio canonical)

---

## Orden de Ejecución

```
1. Crear rama fix/vt-01-alt-text
   └─ Implementar alt text en todas las imágenes
   └─ Verificar con axe / Lighthouse A11y
   └─ Commit + merge a main

2. Crear rama fix/vt-02-canonical-seo
   └─ Agregar canonical links y metadata
   └─ Verificar con pnpm build + Lighthouse SEO
   └─ Commit + merge a main

3. Actualizar LEDGER (L-055, L-056)

→ FIN: 16/16 issues resueltos
```

---

## Protocolo de Validación (vt-landing)

```bash
# Instalación
cd vt-landing
pnpm install

# Linting
pnpm lint

# Build (asegura no hay errores Next.js)
pnpm build

# A11y testing (si existe)
pnpm test:a11y

# SEO audit (manual)
# 1. Chrome DevTools → Lighthouse → Accessibility + SEO
# 2. axe DevTools: https://www.deque.com/axe/devtools/
# 3. Google Search Console (si prod)
```

---

## Referencias

- **WCAG 2.2 AA:** https://www.w3.org/WAI/WCAG22/quickref/
- **Next.js Metadata:** https://nextjs.org/docs/app/building-your-application/optimizing/metadata
- **Canonical URLs:** https://developers.google.com/search/docs/crawling-indexing/canonicalization
- **axe DevTools:** https://www.deque.com/axe/devtools/

---

## Notas

- **Repo separado:** vt-landing está **fuera** de F:\Code\VT. Clonar por separado si no existe.
- **Dominio real:** Verificar `.env.production` para URL canonical correcta.
- **Tracking params:** Canonical NUNCA lleva `?utm_*` ni `?fbclid`. Strip automático o manual.
- **Deadlines:** Completar antes de siguiente release de landing (verifcar timeline con producto).

---

**Documento creado:** 2026-09-25  
**Estado:** Guía para resolver VT-01 y VT-02  
**Acción siguiente:** Checkout vt-landing, crear rama fix/vt-01-alt-text
