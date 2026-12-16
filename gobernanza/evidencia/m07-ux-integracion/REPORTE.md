# M07 UX e integración — reporte (revisión sobre `2a158636`)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** 7 puntos de la revisión de Cristóbal (app levantada en local). Sin merge / sin despliegue / sin migraciones nuevas ni edición de selladas (0138 espera decisión).

---

## 1. Propuesta de IA (plantilla de 3 secciones)

- Mock (`borrador-informe-mock.ts`): prosa **distinta por sección** a partir de los seguimientos reales (ángulo por código/título + índice). Prueba que falla si ≥3 secciones comparten el mismo texto.
- `sinIdentidades`: anonimiza **personas** a `[persona]`; **no** colapsa UnACh y Agrícola en un solo `[organización]` (no hay certeza para rematerializar ambas).
- Rematerialización: `[organización]` = **empresa de acogida** (publicadora de la oportunidad), no el tenant universidad. Si no hay nombre resuelto, el marcador queda y la propuesta se rechaza.
- Captura con plantilla «Actividades realizadas / Aprendizajes / Evaluación del desempeño»: UnACh permanece donde venía del seguimiento; Agrícola Las Vegas Ltda. sustituye el marcador de acogida.

**Capturas:** `despues/b4-borrador-ia-tres-secciones.png` (+ `-390`), también `b4-borrador-ia(-390).png`.

## 2. Informe firmado

- Semilla local: un solo firmado con prosa coherente de **Camila Soto Rojas** (actividades / aprendizajes / evaluación distintas; nota 6; 120 h). El disparador `internship_report_cada_parte` impide UPDATE en firmado: la semilla lo desactiva sólo en la TX local.
- **Producción:** sí pueden existir firmados con el relleno antiguo («Borrador propuesto…», «sin datos personales», «[personal de [organización]]», seguimientos de otra persona). Un firmado es inmutable; **no se modifican datos de producción** en este trabajo. Quienes firmaron bajo el mock/relleno viejo conservan ese texto hasta una política de reemisión (fuera de alcance).

**Capturas:** `despues/b3-informe-firmado-lectura.png`, `…-390.png`.

## 3. Evidencia / nombres

- Oportunidades con títulos y descripciones realistas y distintos; plantillas sin «· 2 · v1» / «· v2» en el título (la versión >1 va como línea secundaria «Versión N»).
- Indicador «N» de Next.js: oculto **sólo en captura** (CSS inyectado).

**Capturas:** `despues/plantillas-realistas(-390).png`, oportunidades en `despues-estandar/univ-*` y `empresa-*`.

## 4. Oportunidades: título y descripción

- Celda con el mismo patrón que Necesidades: `celdaTitulo` en columna (título + `fundamento`), universidad / empresa / operador.

**Capturas:** `despues-estandar/univ-oportunidades-escritorio.png`, `empresa-oportunidades-escritorio.png`, `despues/operador-oportunidades-escritorio.png` (+ 390).

## 5. Móvil 390 (Shell compartido)

- `Shell.module.css`: más `padding-bottom` en `<768` (control táctil + caption + safe-area + `3xl`) para que el scroll deje el último bloque por encima de la tira.
- Antes: `antes-compartido/{needs,projects,challenges,agreements}-390.png`.  
- Después: `despues-compartido/` (mismas rutas) y `despues-estandar/*-390.png` de prácticas.

## 6. Puerta (guion 95)

- Declarado en `scripts/caminos-simulados.registro.json` (SIM-01): `borrador-informe-mock.ts` (`fichero-simulado`) e `importa-simulado` en `mock.adapter.ts`. Regenerado `docs/architecture/DATOS-SIMULADOS.md` con `--escribir`.
- Medido: `caminos simulados: ninguno sin declarar`.
- **0138:** sin editar; espera decisión de Cristóbal.

## 7. Operador (lectura)

- Vista «de lectura»: el botón «+ Solicitar una práctica» queda detrás de `!soloLectura` (operador/estado). Verificado en captura: no aparece.

**Capturas:** `despues/operador-oportunidades-escritorio.png`, `…-390.png`.

---

## Fuera de alcance

Mi trabajo · prácticas; Ciencia de los datos; merge; despliegue; migraciones nuevas / 0138.

## Artefactos

En `gobernanza/evidencia/m07-ux-integracion/` y `/opt/cursor/artifacts/m07-*.png`.
