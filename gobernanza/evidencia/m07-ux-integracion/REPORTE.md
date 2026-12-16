# M07 UX e integración — reporte (revisión sobre `54a15fce`)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Hash publicado:** `aecaf077` (fix en `6fa8994e`)  
**Alcance:** 5 defectos. Sin merge / sin despliegue / sin migraciones (0138 espera decisión).

---

## 1. IA — prosa por propósito

- Actividades narra lo hecho; Aprendizajes dice qué se aprendió; Evaluación juzga.
- Secciones distintas; con N seguimientos, Evaluación usa todos (incl. María del 09-04).
- Sin copia literal «A. Después, b»; sin relleno; sin cambiar nombres de terceros.
- Pruebas: dos seguimientos (ninguna sección = otra) y cuatro (se usan todos).

## 2. aliasesDeOrgs

- Prioriza `organization.abbreviation`.
- `UnACh` sólo si la pedidora es Adventista (o su abbreviation es UnACh); no por contener «universidad».

## 3. Capturas

- `capturar-estandar.mjs` y `capturar-informe-ia.mjs`: plantillas/carreras por API; **sin** `DISABLE TRIGGER`.
- Personas: no hay PATCH de `full_name` en el producto (sólo alta). **No se renombran por SQL**; justificado en los scripts.

## 4. Contador «Informes»

- Contaba sólo informes ya cargados al expandir → 0 al montar.
- Ahora `recargarAsignaciones` precarga `listReports` de cada asignación (borrador + firmado).

## 5. Proveedor de IA (producción vs mock)

| Ámbito | Qué corre |
|---|---|
| **Producción** (`NODE_ENV=production`) | El adaptador `mock` **está prohibido** (`adaptadorDePruebasPermitido`). AI-06 hereda `AI_PROVIDER` del entorno (fila `provider` NULL). Si `AI_PROVIDER=gemini` + clave → **prosa del modelo Gemini**. Si estuviera mal puesto en `mock`, el usuario vería **503**, no texto fijo. Valor exacto de Railway: **NO MEDIDO** en esta sesión (sin CLI). Diseño documentado: Gemini. |
| **Local de esta VM** | `.env`: `AI_PROVIDER=mock` + `VT_ARNES_DE_PRUEBAS=true` → la prosa de capturas/local sale del **mock** (`borrador-informe-mock.ts`). |
| `/health` `asistencia-ia` | Sólo kill-switch; no revela proveedor ni llama a Gemini. |

Sin cambios a secretos ni a configuración de producción.

## 6. 0138

Sin editar.

---

## Artefactos

`gobernanza/evidencia/m07-ux-integracion/` · `/opt/cursor/artifacts/m07-*.png`
