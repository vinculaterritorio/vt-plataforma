# Acta Gate G-F1 — Diseño de datos (F1, 5 módulos)

**Fecha:** 2026-08-27 · **Veredicto:** `APPROVE_WITH_FINDINGS`
**Concilio convocado:** núcleo (SPEC, CODE, REVIEW, CONTRA) + DATA-ARCH, SEC-ARCH, ARQ (D1) + **BI** (nombrado explícitamente pese a X-02: lo ejerce el agente hasta que P-03 designe humano) + PRIV-LEGAL (D5) + REQ-LEAD (verificación de IDs).
**Rector:** `PROMPT_ARRANQUE.md` §F1 original (restaurado L-012) — 5 módulos D1–D5.

## Criterio del gate: "el modelo lógico soporta las métricas de D2 respetando D4 y D5"

| Verificación | Resultado | Evidencia |
|---|---|---|
| D1 destilado solo del DDL real, con cita archivo:línea por entidad | ✅ 8 entidades + 1 vista, cero columnas inventadas | `data/modelo-logico.md` §1-§2 |
| Dependencia dura D1→D2 (métricas calculables) | ✅ 8/15 CALCULABLE-VS01; las no calculables trazadas a brecha B-xx o a VS-02+, ninguna con columnas fantasma | `metricas.md` col. Fuente/Estado |
| D3 trazado a D2 | ✅ 15 preguntas, todas con ancla y con M-xx o VACÍO explícito | `preguntas-negocio.md` |
| D4 respeta D1 (no promete niveles sin tabla) | ✅ Niveles ecosistema/unidad/territorio condicionados a B-01/B-03/B-02 | `dimensiones.md` §1, §3 |
| D5 clasifica columnas reales y bloquea comparaciones sin umbral | ✅ Regla puente activa (Q-R4 bloqueada) | `privacidad.md` §3 |
| IDs `VT-*`: verificación mecánica contra ANX-01 | ✅ 35 IDs únicos citados en `data/`; 0 Requirement IDs inexistentes (6 no-MRR legítimos: `VT-DEC-*` decisiones, `VT-US-*` historias, 2 prefijos de familia en prosa) | grep 27-08, transcript |
| Cero dato sintético | ✅ con salvedad: fórmulas D2 y umbrales D4/D5 rotulados **PROPUESTA/[VACÍO]**, sin efecto hasta firma | pies de cada módulo |
| Muestreo de anclaje (10 afirmaciones por módulo) | ✅ 10/10 D1 (spot-check contra DDL); 10/10 D2/D3 (contra Estrategia §11/§12); D4/D5 contra B4/ANX-01 | revisión REVIEW |

## Objeciones de CONTRA (textuales)

1. "D2 no cierra BI-01: una fórmula sin firma de Product es una opinión bien formateada." — **Acogida.** BI-01/BI-05/BI-02/BI-03 quedan `encapsulados, pendientes de firma P-03`; el gate no los declara resueltos.
2. "El mapeo 21.719 de D5 lo hizo el agente; presentarlo como cumplimiento sería el riesgo que él mismo advierte." — **Acogida:** nada marcado ✔, cierre de BE-03 condicionado a P-04, advertencia en cabecera.
3. "D1 declara 'modelo lógico' pero cubre solo VS-01; A4-OI-005 pide el modelo completo." — **Acogida:** alcance rotulado VS-01; A4-OI-005 = cierre parcial; B-08 registra el resto.
4. "Dos brechas son P0 (B-03/VT-M01-RF-002) y quedaron 'VS-02'. Diferir un P0 sin registro viola ANX-06 Regla 3." — **Acogida:** B-03 escalada a PREGUNTAS_ABIERTAS (dentro de P-07/P-10, refinamiento D1 del backlog); no se difiere unilateralmente.

## Findings
- **F1-1:** cuatro cierres (BI-01/02/03/05) condicionados a firma humana P-03.
- **F1-2:** BE-03 condicionado a validación legal P-04; runbook de incidentes sin paso de notificación regulatoria.
- **F1-3:** P-16 nueva (umbrales small-N).
- **F1-4:** B-03 (unit, P0) requiere decisión de fase en refinamiento.

## Consecuencia
F1 cerrada. **F2 abre** (autorización de encadenamiento: L-014). ADR-061 integrado a `vinculaterritorio-repo/docs/adr/` con revisión de los tres roles registrada aquí (directriz L-004).
