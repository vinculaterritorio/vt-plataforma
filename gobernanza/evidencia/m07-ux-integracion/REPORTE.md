# M07 UX e integración — reporte (revisión sobre `f676d153`)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Hash publicado:** `268b7a61`  
**Alcance:** 5 defectos de Cristóbal. Sin merge / sin despliegue / sin migraciones (0138 espera decisión).

---

## 1. IA — terceros y prosa

- Marcadores tipados: `[persona]` / `[organización]` = estudiante / acogida; `[persona:N]` = terceros (mapa al nombre original); `[organización:pedidora]` = universidad.
- Rematerializa sin atribuir hechos de María/UnACh a Camila/Agrícola.
- Sin relleno «Trabajo de X en Y.»; Evaluación usa los seguimientos.
- Prueba: seguimiento «María González de UnACh… Agrícola.» → conserva María y la universidad.

**Capturas:** `despues/b4-borrador-ia-tres-secciones(-390).png` (Evaluación con María González / UnACh→Universidad Adventista).

## 2. e2e fecha

- `fechaAtomica` ya no sustituye `-` por U+2011; el no-corte lo hace `.date { white-space: nowrap }`.
- Suite M07: **11/11**.

## 3. Captura sin DISABLE TRIGGER

- `capturar-informe-ia.mjs`: plantillas por `new-version` → `PATCH` → `publish`. Personas con SQL sin disparadores de plantilla. Firmado por API.

## 4. Ltda. a 390

- NBSP antes de Ltda. al rematerializar; `overflow-wrap: break-word` (no `anywhere`) en la propuesta.

## 5. 390 fin de scroll

- Antes = padding real de `origin/main` (`var(--vt-space-4xl)`), no 0.5rem inventado.
- Después = CSS de la rama.

## 6. 0138

Sin editar.

---

## Artefactos

`gobernanza/evidencia/m07-ux-integracion/` y `/opt/cursor/artifacts/m07-*.png`.
