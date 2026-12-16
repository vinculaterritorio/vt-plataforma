# M07 UX e integración — reporte (revisión punta 20d96bd)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** revisión Cristóbal (8 puntos). Sin merge / sin despliegue.  
**Estándar:** `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`  
**Capturas lista:** `despues-estandar/` · **informe/plantilla:** `despues/b3-*`, `despues/b4-*` (+ `-390`)

---

## 1. Texto interno visible (empresa y editores)

- Bloque de registro empresarial: «Registrar a un estudiante que ya realiza su práctica aquí» + bajada «Queda asignado a una oportunidad tuya y pasa a seguimiento, sin pasar por la publicación abierta.»
- Sin «canal C», «marketplace», `allow_company_register`, campos/códigos VTQA ni «Código» en el editor de plantillas (sólo título/etiqueta).
- Columna/rótulos: «Vínculo» / «Vinculadas»; selector «Vincular a un desafío o proyecto».
- Captura: `despues-estandar/empresa-oportunidades-escritorio.png`.

## 2. Bajada del encabezado por rol

- Universidad: publica/sigue, carreras, cupos, estudiantes, plantillas.
- Empresa: publica, revisa, registra a quien ya está, seguimiento.
- Operador/estado: consulta de lectura en el territorio.
- Código: `apps/web/src/app/(protected)/internships/page.tsx` → `bajadaPorRol`.

## 3. Altas detrás de botón (lista primero)

Misma pauta en Oportunidades (nueva oportunidad, registro alumno, proyecto colaborativo), Plantillas («+ Nueva plantilla» bajo la tabla), Oferta, Estudiantes y cupos/marcos. El formulario sólo al pulsar.

## 4. Filtro de período (antes «cohorte»)

Select «Período» con «Todos los períodos» + valores existentes (p. ej. `2027-1`), estilo filtros de plataforma. Captura: `univ-estudiantes-escritorio.png`.

## 5. Pestañas en móvil = Necesidades

`segmented-filter.module.css` ≤47.9375rem: cada segmento con caja (borde + fondo); al envolver a 2 filas no pierde el aspecto de segmento. Comparar `needs-390` vs `univ-oportunidades-390`.

## 6. Recapturas informe / plantilla (sin códigos VTQA)

| Captura | Viewport |
|---|---|
| `despues/b3-plantilla-borrador.png` (+ `-390`) | editor sin campo Código; título legible |
| `despues/b3-formulario-informe.png` (+ `-390`) | plantilla por título, sin VTQA-REC-… |
| `despues/b3-informe-borrador.png` (+ `-390`) | borrador |
| `despues/b3-informe-firmado.png` (+ `-390`) | firmado |
| `despues/b4-borrador-ia.png` (+ `-390`) | propuesta de IA |

Confirmado: no aparece `VTQA-REC-tpl-…` ni campos «Código» en secciones/rúbrica. El e2e usa nombres legibles (`marca()` con hora, no hash).

## 7. `origin/main` (9ffefca)

Integrado: merge `350fe94f` (L-262/L-263 docs). HEAD de la rama incluye esos asientos.

## 8. Puerta rama vs main + e2e M07

### e2e M07 (`CI=1`, chromium) — 11/11

| Spec | Resultado |
|---|---|
| `m07-ciclo-dos-partes` (4) | passed |
| `m07-oleada-b` (2) | passed |
| `m07-practicas` (3) | passed |
| `m07-recorrido-funcional` (2) | passed |

Log: `/tmp/m07-e2e-final.log` · Playwright exit **0**.

### Puerta (dual)

| Árbol | Commit | Exit | Fallos |
|---|---|---|---|
| Árbol | Medición | Resultado |
|---|---|---|
| Rama `343704a5` | `pnpm gate` completo | exit **2** · 2 fallos, ambos **0138** · `/tmp/gate-rama-m07-3.log` |
| `origin/main` `9ffefcac` | `node scripts/check-migraciones-rls.mjs` | exit **1** · mismo texto 0138 · `/tmp/rls-main.txt` |
| Diff `rls-main` vs `rls-rama` | — | **vacío** (la rama no agrega fallos) |

La puerta completa sobre un worktree de main sin `pnpm install` propio no es comparable (fallos de entorno). La firma autoritativa compartida es el check de 0138, idéntico en ambos árboles. En la rama: API **3321** (+11 skipped), web **2606**, `@vt/ui` **524**, landing **14**.

---

## Artefactos

- `/opt/cursor/artifacts/m07-empresa-oportunidades-escritorio.png`
- `/opt/cursor/artifacts/m07-univ-estudiantes-escritorio.png`
- `/opt/cursor/artifacts/m07-univ-oportunidades-390.png`
- `/opt/cursor/artifacts/m07-b3-*.png` / `m07-b4-*.png`
