# M07 UX e integración — reporte (revisión sobre `e3676e33`)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Hash publicado:** `7a44fa82`  
**Alcance:** 7 pendientes de Cristóbal. Sin merge / sin despliegue / sin migraciones (0138 espera decisión).

---

## 1. Propuesta de IA

- Mock reparte seguimientos: Actividades ← 1.º; Aprendizajes ← 2.º; Evaluación valora el período sin repetir el mismo párrafo.
- Prosa natural: sin «En Actividades realizadas…», sin relleno («concretó lo observado…», «queda sujeto a revisión humana»), sin doble punto.
- Prueba: falla si una misma frase de seguimiento aparece en todas las secciones.
- Anonimización: orgs conocidas (acogida + tenant) se sustituyen enteras a `[organización]` **antes** de tokenizar personas (evita «Las Vegas» → `[persona]` → «Camila… Ltda.»). Rematerializa con la acogida.

**Capturas:** `despues/b4-borrador-ia-tres-secciones(-390).png` — propuesta **debajo** de «Proponer borrador con IA».

## 2. Informe firmado (evidencia válida)

- Captura obtenida firmando por API (`POST` borrador → `sign`), **sin** desactivar disparadores ni `UPDATE`/`DELETE` de firmados.
- Script: `firmarInformeLegitimo` en `capturar-informe-ia.mjs`.

**Capturas:** `despues/b3-informe-firmado-lectura(-390).png`.

## 3. Aviso de firmados

- «Los informes firmados de arriba…» sólo si existen firmados/recibidos en la asignación.

**Capturas:** `despues/b3-aviso-nuevo-sin-firmados(-390).png`.

## 4. Propuesta junto a la acción

- Orden del editor: secciones → rúbrica/horas/nota → acciones (incl. Proponer) → propuesta.

## 5. Fechas y nombres

- Fechas con guión no partible (U+2011); `.date { white-space: nowrap }` (átomo corto).
- Org: NBSP antes de Ltda./SpA; en escritorio `nowrap` de la celda organización.

## 6. 390 fin de scroll

- Antes: `antes-compartido/{needs,projects,challenges,agreements}-fin-scroll-390.png` (padding insuficiente inyectado).
- Después: `despues-compartido/*-fin-scroll-390.png` (CSS real del Shell).

## 7. 0138

Sin editar. Espera decisión de Cristóbal.

---

## Artefactos

`gobernanza/evidencia/m07-ux-integracion/` y `/opt/cursor/artifacts/m07-*.png`.
