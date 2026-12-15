# Acta — Concilio M07 Oleada A (Prácticas y tesis)

Fecha: 2026-12-15 (actualizada tras cierre de verificaciones)  
Presidencia: agente constructor (sin opinar sobre decisiones ya firmadas)  
Núcleo: SPEC · CODE · REVIEW · CONTRA  
Especialistas: backend · frontend · bi · ui-ux · qa (CONTRA)

## Mandato

Implementar Oleada A: UI de asignación / seguimiento / cierre, puente
desafío-proyecto, endurecimientos de servicio. Decisiones del dueño ya firmadas:
D7, D13, D11, D1/I-30. Sin migraciones, sin RLS, sin abrir apply, sin producción.
Cierre de verificaciones en la misma rama del PR #473 (sin force-push, sin merge).

## Veredicto

**APROBAR CON HALLAZGOS** (CONTRA objetó; objeciones adoptadas o documentadas).

## Opiniones (etapa 1, independientes)

| Rol | Dictamen |
|---|---|
| backend | Aprobar: validación de ancla y tutor en servicio; checkpoint 409 si no `en_curso`; listado con filtro. |
| frontend | Aprobar: pestañas Oportunidades/Asignaciones; lazy de postulaciones; D7 cierra sólo si org publicadora; ancla prefill. |
| bi | Aprobar sin métricas nuevas; small-N no aplica a este módulo en la oleada. |
| ui-ux | Aprobar con tokens existentes; sin literales de color; checklist DoD en componentes reusados. |
| qa (CONTRA) | Ver objeciones. |

## Objeciones del CONTRA (obligatorias)

1. **O1 — Verde falso del ciclo:** con `apply` en 403, un e2e que «postula» por API miente.  
   **Adopción:** el e2e y las pruebas HTTP siembran postulaciones por SQL y lo dicen en el propio spec / DESPUES.txt. **Medido:** e2e M07 4/4 con fixture SQL.

2. **O2 — D7 en API:** si la universidad puede cerrar por API, la UI sola no basta.  
   **Respuesta (dueño D7):** restringir sólo UI; no cambiar API. Queda medido B-3 = 200. Documentado. **Medido en UI:** e2e ciclo D7 (universidad sin Cerrar; empresa cierra).

3. **O3 — D13 «proyecto donde participa»:** D13 exige participa→201; bajo RLS
   vigente eso es imposible sin migración. Medido: participante ve
   `project=0`, `project_organization=0` y predicado=0 aunque la fila PO
   exista (dueña ve predicado=1). El servicio consulta la tabla correcta;
   la semilla está bien; la política `project_organization_se_lee_con_su_proyecto`
   exige ver el `project`, que `project_tenant_isolation` oculta.  
   **Adopción / no-arreglo:** sin migración ni RLS (mandato). I-9 mide
   propio=201 / participa=400 / fantasma=400; I-9b el predicado 1→0.
   Acta de causa: `gobernanza/evidencia/m07-oleada-a/D13-CAUSA-RAIZ.txt`.

4. **O4 — Bandeja:** no meter prácticas «por completar».  
   **Adopción:** comentario D11; e2e D11 verde.

5. **O5 — Trinquete:** un test debe ponerse rojo si se rompe la regla.  
   **Adopción:** baseline B-1/B-2/B-4 + puente I-2/I-9 afirman 400/409.

## Decisiones aplicadas (no se reabren)

| Id | Aplicación |
|---|---|
| D7 | UI: botón cerrar sólo si org publicadora = org activa. API sin cambio (B-3=200). |
| D13 | Servicio: dueña OR EXISTS en `project_organization`. HTTP participa→201 **bloqueado por RLS** (medido); I-9b acredita el predicado. UI lista anclas propias visibles. |
| D11 | Bandeja sin prácticas. |
| D1/I-30 | `apply` sigue 403; sin rol estudiante. |

## Evidencia medida (2026-12-15 tarde)

| Comando | Resultado | Evidencia |
|---|---|---|
| `PSQL_BIN=… pnpm gate` | exit 2 · 2 rojos (autor + audit critical); SQL 57/57; api 3263; web 2602 | `gobernanza/evidencia/m07-oleada-a/DESPUES-gate-v3.log` |
| e2e M07 (`m07-ciclo-dos-partes`) | **4/4 passed** (re-corrido D13) | `DESPUES-e2e-m07-v9.log` |
| e2e suite completa | **327 passed · 21 failed** (fallos ajenos a M07) | `DESPUES-e2e-completo-v2.log` |
| vitest puente+baseline | **9/9 passed** (I-9 / I-9b D13) | `DESPUES-http-d13-v4.log` |
| RLS participante (A–F) | project/po/predicado = 0; dueña predicado = 1 | `D13-CAUSA-RAIZ.txt`, `D13-MEDICION-participante.log` |
| InternshipsList unit | **17/17** | `DESPUES-web-unit-v3.log` |
| Huella RLS | idéntica a ANTES | `huella-rls-*.md5` |

Detalle: `gobernanza/evidencia/m07-oleada-a/DESPUES.txt`. Conciliación C-22.

## Correcciones del cierre de verificaciones

- Anclas independientes de `listMemberships` (403 del representante).  
- Refresh de postulaciones tras Seleccionar.  
- Semilla e2e robusta (UUID vs etiqueta `INSERT 0 1`; set_config 0111).  
- Wrapper Next e2e (sin nudge Cursor; `.next-e2e`).  
- Rutas M07 fuera de `SIN_PANTALLA`.

## Qué queda fuera / NO MEDIDO o bloqueado

- Abrir postulación (D1).  
- HTTP participa→201: **bloqueado por RLS** (causa raíz documentada; requiere migración o SECURITY DEFINER — no hecho).  
- Reescribir autor `cursoragent` (exige force-push; prohibido).  
- Audit critical `cross-spawn` (preexistente vía eslint).  
- 21 e2e rojos ajenos a Oleada A.  
- Merge / despliegue / producción (prohibidos).
