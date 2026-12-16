# M07 UX e integración — reporte (revisión punta 9db510c)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** 6 puntos de la revisión sobre `9db510c`. Sin merge / sin despliegue.  
**Estándar:** `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`  
**Capturas:** `despues-estandar/` · informe/IA: `despues/b3-*`, `despues/b4-*`

---

## 1. Propuesta del asistente (no el prompt)

**Problema:** `prepararContextoBorrador` arma `description` con «Secciones pedidas: - code: title…»; el mock `deriveFromDocument` ecoaba la primera frase del prompt a la UI.

**Arreglo:**
- Arnés `apps/api/src/modules/ai/borrador-informe-mock.ts`: si el prompt es de informe, una sugerencia de prosa por sección (distinta para asistencia vs resto).
- `mapearSugerenciasABorradores` + `parecePromptDeBorrador` en `informes-ia.service.ts`: si el proveedor devuelve el prompt, se sustituye por prosa.
- Red de seguridad en `InternshipReportEditor` (no pinta «Secciones pedidas»).
- Pruebas: `informes-ia.service.test.ts`, `borrador-informe-mock.test.ts`, aserción en `practicas-ia-b4-http.test.ts` (falla si hay «Secciones pedidas»).

**Captura:** `despues/b4-borrador-ia.png` — prosa por sección, sin «Secciones pedidas» ni códigos.

## 2. Un solo rótulo por sección en el editor

Se quitó el `<h3>` duplicado; queda el `label` del `Textarea` (asociado al campo).

Medido en captura: `rotulos Resumen label/h3: 1 0`.  
**Captura:** `despues/b3-formulario-informe.png`.

## 3. SegmentedFilter móvil = Necesidades

La media query ≤47.9375rem que convertía cada opción en caja suelta **se revirtió**. Se mantiene la especificidad `.grupo .segmento.segmento` (escritorio = segmentos de Necesidades).

**Medición 390 px (estilos calculados, mismos en ambos):**

| | Necesidades | Prácticas |
|---|---|---|
| `grupo.display` | flex | flex |
| `grupo.borderTopWidth` | 1px | 1px |
| `grupo.borderStyle` | solid | solid |
| `grupo.gap` | normal | normal |
| `segmento.borderRadius` | 0px | 0px |

Antes (con media query de cajas): `despues-estandar/needs-390-antes-segmented.png`  
Después: `despues-estandar/needs-390.png` · `despues-estandar/univ-oportunidades-390.png`

## 4. `white-space: nowrap` en NeedsList compartido

Se **revirtió** el `nowrap` añadido a `.date` y `.organizacion` en `NeedsList.module.css` (lo usan Necesidades, Proyectos, Desafíos, Convenios y Prácticas). Sin corte de línea forzado compartido.

**Capturas sin desborde aparente:**  
`projects-escritorio.png` / `projects-390.png` · `challenges-escritorio.png` / `challenges-390.png` · `agreements-escritorio.png` / `agreements-390.png` · `needs-escritorio.png` / `needs-390.png`.

## 5. Plantillas: botón «+ Nueva plantilla» y filas distinguibles

El botón sigue **debajo de la tabla** (mismo patrón que Estudiantes). Captura enfocada: `despues-estandar/univ-plantillas-boton-nueva.png`.

Filas «Informe B4 IA · v1» repetidas: se renombraron en la base de evidencia a `Informe final · universidad (1)…(6)` (bypass del trigger de vigente solo en el arnés de captura; no es migración).

## 6. Puerta completa rama vs `origin/main`

Ambos con `pnpm gate` completo. Main en worktree `/tmp/vt-gate-main` (`origin/main` `9ffefcac`), `COMPOSE_PROJECT_NAME=vt`, `PGPORT_APP=55432`, `PSQL_BIN='docker exec -i vt_postgres psql'`.

| Árbol | Exit | Pasos en rojo | Notas |
|---|---|---|---|
| Rama (`cursor/m07-ux-integracion-8dac`) | **2** | 2: `pruebas de los guiones` · `migraciones no validan a ciegas` | API **3327** passed (+11 skipped) · web **2606** · `@vt/ui` **524** · log `comparacion/GATE-rama.log` |
| `origin/main` `9ffefcac` | **9** | 9: esquema · huella RLS · suites SQL · guiones · inventarios · **0138** · tests/lint · suite-vs-base | log `comparacion/GATE-main.log` |

**0138 (idéntico en ambos):**  
`0138_marco_de_practicas_univ_empresa.sql: añade una clave foránea y no lleva «SET LOCAL row_security = off» ni «-- rls-no-aplica: <motivo»`.

La rama **no agrega** el fallo 0138 (ya está en main). Main sale peor (exit 9) porque su `huella-rls.txt` aún espera 88 tablas y el esquema aplicado cuenta 90; la rama ya alinea la huella (diff previo en la misma rama). No se tocón migraciones en esta ronda.

---

## Artefactos en `/opt/cursor/artifacts/`

- `m07-b4-borrador-ia.png` · `m07-b3-formulario-informe.png`
- `m07-needs-390-antes-segmented.png` · `m07-needs-390-despues.png`
- `m07-univ-oportunidades-390.png` · `m07-univ-plantillas-boton-nueva.png`
- `m07-projects-*.png` · `m07-challenges-*.png` · `m07-agreements-*.png`
