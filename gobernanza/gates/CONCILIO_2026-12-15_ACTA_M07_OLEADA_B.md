# Concilio del 15-12-2026 — M07 Oleada B (firmas D14–D26)

**Preside:** Cursor (agente cloud), sin opinar sobre el fondo ya firmado.
**Mandato:** el dueño (Cristóbal Herrera) firmó el 15-12-2026 las decisiones
D14 a D26 del diseño de la Oleada B tal como vienen recomendadas
(D14 = opción A). Este acta registra la firma y el plan de entrega; no reabre
el fondo.

**Documentos:**
- Propuesta: `gobernanza/propuestas/PROPUESTA_M07_OLEADA_B_2026-12-15.md`
- Decisiones: `gobernanza/DECISIONES_DUENO_2026-12-15.md`
- Asiento: LEDGER L-257
- Evidencia de supuestos [S]: `gobernanza/evidencia/m07-oleada-b/b0/SUPUESTOS_MEDIDOS.md`

## 1. Qué se firmó

Las doce decisiones D-14 … D-26 del diseño, sin cambio de recomendación.
Resumen operativo para B0–B2:

1. **Postula la universidad** por su estudiante inscrita con consentimiento
   (D-14 A). No hay rol `estudiante` en esta oleada (D-15).
2. **Carreras propias** por universidad (D-16); cupos en **rango** informativo
   (D-17); área de empresa + área disciplinar (D-18).
3. **Consentimiento** lo registra la universidad; sin menores; sin RUT ni fecha
   de nacimiento (D-19).
4. Matriz de roles M07 (D-25). Forma: un PR por fase, sin merge ni despliegue
   sin orden (D-26).
5. D-20 a D-24 quedan firmadas para B3–B5; **no se construyen** en esta tanda.

Se mantienen D7, D10 y D11.

## 2. Plan de entrega (esta tanda)

| Fase | PR | Contenido |
|---|---|---|
| B0 | este | Gobernanza: propuesta, decisiones, acta, L-257, supuestos medidos |
| B1 | siguiente | Migraciones 0128–0129 + API + UI (pestañas en `/internships`) |
| B2 | apilada sobre B1 | Migraciones 0130–0131 + reapertura de postulación sólo universidad |

**Prohibido en esta tanda:** merge a `main`, despliegue, migraciones en
producción, force-push, tocar `definicion/` (el diseño no lo exige para B0–B2).

## 3. Supuestos [S] medidos antes de construir

Ver `gobernanza/evidencia/m07-oleada-b/b0/SUPUESTOS_MEDIDOS.md`. Ninguno
resultó falso de forma que cambie el diseño de B1/B2. Ajustes mínimos
documentados ahí (FK opcional de evidencia de consentimiento; cable trampa
de 0111 se actualiza en 0131).

## 4. CONTRA (registro)

Objeción permanente que el diseño ya asimila y que B2 debe acreditar:

- No agregar columnas ni disparadores a `internship_application` (cable
  trampa de 0111). Vínculo estudiante↔postulación vía `student_enrollment` y
  redefinición de `vt_internship_application_cada_parte()`.
- El cliente no nombra `applicantPersonId`: nombra `enrollmentId` (CONTRA de
  #364 / L-220).
- Empresa que postula sigue en 403. Universidad sin consentimiento → 409/42501.
- UI: cero ítems nuevos de menú; pestañas dentro de `/internships`.

## 5. Qué no se decidió aquí

Ratificación posterior de I-30 como «cerrada por D-14» en issues; despliegue
y migraciones de producción; B3–B5; identidad acotada (paso C de D-14).
